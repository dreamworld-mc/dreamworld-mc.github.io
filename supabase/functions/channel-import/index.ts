// DreamWorld — перенос старых постов Telegram-канала в ленту сайта.
// Бот видит только новые посты, поэтому старые берём с открытой страницы канала t.me/s/<канал>.
// Одна страница (около 20 постов) за вызов; ответ говорит, с какого поста продолжать.
//
// Вызов: POST с заголовком x-import-key = секрет бота (из private.settings), тело {"before": 123, "dry": false}.
// Повторный перенос не создаёт дублей: у каждого поста постоянный ключ web:<id>.

import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

type Entity = { type: string; offset: number; length: number; url?: string }

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')

const TAGS: Record<string, string> = {
  b: 'bold',
  strong: 'bold',
  i: 'italic',
  em: 'italic',
  u: 'underline',
  s: 'strikethrough',
  del: 'strikethrough',
  code: 'code',
  pre: 'pre',
  'tg-spoiler': 'spoiler',
  blockquote: 'blockquote',
}

/** HTML текста поста → обычный текст + форматирование как у Telegram (смещения в UTF-16) */
function htmlToText(html: string): { text: string; entities: Entity[] } {
  // эмодзи Telegram рисует картинкой, внутри лежит сам символ
  html = html.replace(/<i class="emoji"[^>]*>\s*<b>([\s\S]*?)<\/b>\s*<\/i>/g, '$1')
  let text = ''
  const entities: Entity[] = []
  const stack: { tag: string; type: string | null; start: number; href?: string }[] = []
  const re = /<(\/?)([a-z0-9-]+)([^>]*)>|([^<]+)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      text += decode(m[4])
      continue
    }
    const [, close, rawTag, attrs] = m
    const tag = rawTag.toLowerCase()
    if (tag === 'br') {
      text += '\n'
      continue
    }
    if (!close) {
      let type = TAGS[tag] ?? null
      if (tag === 'span' && /tg-spoiler/.test(attrs)) type = 'spoiler'
      const href = tag === 'a' ? decode(attrs.match(/href="([^"]*)"/)?.[1] ?? '') : undefined
      if (tag === 'a') type = 'link'
      stack.push({ tag, type, start: text.length, href })
      continue
    }
    // закрывающий тег
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].tag !== tag) continue
      const open = stack.splice(i, 1)[0]
      const length = text.length - open.start
      if (!open.type || length <= 0) break
      if (open.type === 'link') {
        const inner = text.slice(open.start)
        if (inner.startsWith('#')) entities.push({ type: 'hashtag', offset: open.start, length })
        else if (inner.startsWith('@')) entities.push({ type: 'mention', offset: open.start, length })
        else if (open.href) entities.push({ type: 'text_link', offset: open.start, length, url: open.href })
      } else entities.push({ type: open.type, offset: open.start, length })
      break
    }
  }
  // лишние пробелы по краям
  const lead = text.length - text.trimStart().length
  const trimmed = text.trim()
  return {
    text: trimmed,
    entities: entities
      .map((e) => ({ ...e, offset: e.offset - lead }))
      .filter((e) => e.offset >= 0 && e.offset + e.length <= trimmed.length)
      .sort((a, b) => a.offset - b.offset),
  }
}

/** Текст внутри блока: ищем закрывающий </div>, учитывая вложенные div */
function innerDiv(html: string, from: number) {
  const open = html.indexOf('>', from) + 1
  let depth = 1
  const re = /<(\/?)div\b[^>]*>/g
  re.lastIndex = open
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1
    if (depth === 0) return html.slice(open, m.index)
  }
  return html.slice(open)
}

interface WebPost {
  id: number
  date: string
  views: number
  text: string
  entities: Entity[]
  photos: string[]
  videos: string[]
  tooBig: boolean
  replyTo: number | null
}

function parsePage(html: string, channel: string): WebPost[] {
  const posts: WebPost[] = []
  const re = new RegExp(`<div class="tgme_widget_message [^"]*"[^>]*data-post="${channel}/(\\d+)"`, 'gi')
  const starts: { id: number; at: number; cls: string }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) starts.push({ id: Number(m[1]), at: m.index, cls: m[0] })
  for (let i = 0; i < starts.length; i++) {
    const block = html.slice(starts[i].at, starts[i + 1]?.at ?? html.length)
    if (/service_message/.test(starts[i].cls)) continue
    const date = block.match(/<time datetime="([^"]+)"/)?.[1]
    if (!date) continue
    const viewsRaw = block.match(/tgme_widget_message_views">([^<]+)</)?.[1] ?? '0'
    const views = /K/i.test(viewsRaw)
      ? Math.round(parseFloat(viewsRaw.replace(',', '.')) * 1000)
      : /M/i.test(viewsRaw)
        ? Math.round(parseFloat(viewsRaw.replace(',', '.')) * 1_000_000)
        : parseInt(viewsRaw) || 0
    // ответ на другой пост канала: ссылка на него в цитате над текстом
    const replyTag = block.match(/<a[^>]*tgme_widget_message_reply[^>]*>/)?.[0]
    const replyM = replyTag?.match(/href="[^"]*\/(\d+)(?:\?[^"]*)?"/)
    const replyTo = replyM ? Number(replyM[1]) : null
    // текст самого поста (а не цитата сообщения, на которое он отвечает)
    const textAt = block.search(/<div class="tgme_widget_message_text js-message_text[" ]/)
    const { text, entities } = textAt >= 0 ? htmlToText(innerDiv(block, textAt)) : { text: '', entities: [] }
    const photos = [...block.matchAll(/tgme_widget_message_photo_wrap[^"]*"[^>]*background-image:url\('([^']+)'\)/g)].map(
      (x) => x[1],
    )
    const videos = [...block.matchAll(/<video[^>]+src="([^"]+)"/g)].map((x) => decode(x[1]))
    const tooBig = /message_media_not_supported|tgme_widget_message_video_player[^"]*not_supported/.test(block) && !videos.length
    if (!text && !photos.length && !videos.length && !tooBig) continue
    posts.push({ id: starts[i].id, date, views, text, entities, photos, videos, tooBig, replyTo })
  }
  return posts
}

async function save(url: string, ext: string, mime: string) {
  const r = await fetch(url)
  if (!r.ok) return null
  const bytes = new Uint8Array(await r.arrayBuffer())
  if (bytes.length > 49 * 1024 * 1024) return null
  const path = `channel/${crypto.randomUUID()}.${ext}`
  const { error } = await db.storage.from('attachments').upload(path, bytes, { contentType: mime })
  if (error) {
    console.error(error)
    return null
  }
  return db.storage.from('attachments').getPublicUrl(path).data.publicUrl
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('channel import')
  const { data: cfg } = await db.rpc('bot_config')
  if (!cfg?.secret || req.headers.get('x-import-key') !== cfg.secret) return new Response('forbidden', { status: 403 })
  const channel: string = (cfg.channel ?? 'DreamWorldNews').replace(/^@/, '')
  const { before, dry } = (await req.json().catch(() => ({}))) as { before?: number; dry?: boolean }

  const page = await fetch(`https://t.me/s/${channel}${before ? `?before=${before}` : ''}`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DreamWorldImport/1.0)', 'Accept-Language': 'ru' },
  })
  if (!page.ok) return Response.json({ error: `t.me ${page.status}` }, { status: 502 })
  const posts = parsePage(await page.text(), channel)
  if (dry) return Response.json({ count: posts.length, posts })

  let imported = 0
  for (const p of posts) {
    const key = `web:${p.id}`
    // пост уже есть (перенесён раньше или пришёл через бота) — обновим просмотры и ответ
    const { data: exists } = await db
      .from('posts')
      .select('id, views')
      .eq('source', 'telegram')
      .contains('tg_ids', [p.id])
      .limit(1)
      .maybeSingle()
    if (exists) {
      await db
        .from('posts')
        .update({ views: Math.max(exists.views ?? 0, p.views), reply_tg: p.replyTo })
        .eq('id', exists.id)
      continue
    }
    const media: string[] = []
    for (const u of p.photos.slice(0, 10)) {
      const s = await save(u, 'jpg', 'image/jpeg')
      if (s) media.push(s)
    }
    let tooBig = p.tooBig
    for (const u of p.videos.slice(0, 10 - media.length)) {
      const s = await save(u, 'mp4', 'video/mp4')
      if (s) media.push(`${s}#video`)
      else tooBig = true
    }
    const link = `https://t.me/${channel}/${p.id}`
    const body = tooBig ? `${p.text}${p.text ? '\n\n' : ''}🎬 Видео смотри в канале: ${link}` : p.text
    const { error } = await db.from('posts').insert({
      kind: 'news',
      status: 'published',
      body: body.slice(0, 4096),
      entities: p.entities.length ? p.entities : null,
      media,
      source: 'telegram',
      tg_key: key,
      tg_ids: [p.id],
      tg_url: link,
      reply_tg: p.replyTo,
      views: p.views,
      created_at: p.date,
      published_at: p.date,
    })
    if (error) console.error(error)
    else imported++
  }
  const oldest = posts.length ? Math.min(...posts.map((p) => p.id)) : null
  return Response.json({ found: posts.length, imported, next_before: oldest && oldest > 1 ? oldest : null })
})
