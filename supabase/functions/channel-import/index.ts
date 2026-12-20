// DreamWorld — перенос старых постов Telegram-канала в ленту сайта.
// Бот видит только новые посты, поэтому старые берём с открытой страницы канала t.me/s/<канал>.
// Одна страница (около 20 постов) за вызов; ответ говорит, с какого поста продолжать.
//
// Вызов: POST с заголовком x-import-key = секрет бота (из private.settings), тело {"before": 123, "dry": false}.
// Повторный перенос не создаёт дублей и обновляет просмотры, реакции, ответы и комментарии.
// Посты и комментарии, удалённые на сайте, не возвращаются.
// Комментарии берутся из виджета обсуждений Telegram (t.me/<канал>/<пост>?embed=1&discussion=1).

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

/** Подпись канала в конце поста («DreamWorld | Новости Сервера 📌») на сайте не нужна */
const SIGNATURE = /\s*DreamWorld\s*\|\s*Новости Сервера\s*(?:📌\s*)?$/u
function stripSignature(text: string, entities: Entity[]) {
  const cut = text.replace(SIGNATURE, '').trimEnd()
  if (cut.length === text.length) return { text, entities }
  return {
    text: cut,
    entities: entities
      .filter((e) => e.offset < cut.length)
      .map((e) => ({ ...e, length: Math.min(e.length, cut.length - e.offset) }))
      .filter((e) => e.length > 0),
  }
}

/** Эмодзи из Telegram приходят без «цветного» модификатора — добавим, чтобы сердечко не было чёрным */
const fixEmoji = (e: string) => {
  if (e.startsWith('❤') && e[1] !== '\uFE0F') e = '❤\uFE0F' + e.slice(1)
  if (['☃', '✍', '🕊'].includes(e)) e += '\uFE0F'
  return e
}
const num = (s: string) => {
  const v = parseFloat(s.replace(',', '.'))
  return Math.round(/K/i.test(s) ? v * 1000 : /M/i.test(s) ? v * 1_000_000 : v) || 0
}
/** Пропорции картинки для ссылки: сайт заранее оставит под неё место и лента не прыгает */
const withRatio = (url: string, ratio: number | null, video = false) => {
  const parts = [video ? 'video' : '', ratio ? `ar=${ratio.toFixed(3)}` : ''].filter(Boolean)
  return parts.length ? `${url.replace(/#.*$/, '')}#${parts.join('&')}` : url.replace(/#.*$/, '')
}

interface Media {
  url: string
  ratio: number | null
}
interface WebPost {
  id: number
  date: string
  views: number
  text: string
  entities: Entity[]
  photos: Media[]
  videos: Media[]
  tooBig: boolean
  replyTo: number | null
  author: string | null
  reactions: Record<string, number> | null
}

/** Фото в блоке: ссылка и пропорции (Telegram пишет высоту в процентах от ширины) */
function photosOf(block: string): Media[] {
  const out: Media[] = []
  const re = /tgme_widget_message_photo_wrap[^"]*"[^>]*background-image:url\('([^']+)'\)[^>]*>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(block))) {
    const after = block.slice(re.lastIndex, re.lastIndex + 300)
    const pt = after.match(/tgme_widget_message_photo" style="padding-top:([\d.]+)%/)
    out.push({ url: m[1], ratio: pt ? 100 / parseFloat(pt[1]) : null })
  }
  return out
}
function videosOf(block: string): Media[] {
  const out: Media[] = []
  const re = /tgme_widget_message_video_wrap"(?: style="[^"]*?padding-top:([\d.]+)%[^"]*")?[^>]*>\s*<video[^>]+src="([^"]+)"/g
  let m: RegExpExecArray | null
  while ((m = re.exec(block))) out.push({ url: decode(m[2]), ratio: m[1] ? 100 / parseFloat(m[1]) : null })
  return out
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
    const views = num(block.match(/tgme_widget_message_views">([^<]+)</)?.[1] ?? '0')
    // ответ на другой пост канала: ссылка на него в цитате над текстом
    const replyTag = block.match(/<a[^>]*tgme_widget_message_reply[^>]*>/)?.[0]
    const replyM = replyTag?.match(/href="[^"]*\/(\d+)(?:\?[^"]*)?"/)
    // текст самого поста (а не цитата сообщения, на которое он отвечает)
    const textAt = block.search(/<div class="tgme_widget_message_text js-message_text[" ]/)
    const raw = textAt >= 0 ? htmlToText(innerDiv(block, textAt)) : { text: '', entities: [] }
    const { text, entities } = stripSignature(raw.text, raw.entities)
    const photos = photosOf(block)
    const videos = videosOf(block)
    const tooBig = /message_media_not_supported|tgme_widget_message_video_player[^"]*not_supported/.test(block) && !videos.length
    if (!text && !photos.length && !videos.length && !tooBig) continue
    // реакции подписчиков: <span class="tgme_reaction"><i class="emoji"><b>🔥</b></i>4</span>
    let reactions: Record<string, number> | null = null
    const rBlock = block.match(/tgme_widget_message_reactions[^>]*>([\s\S]*?)<\/div>/)?.[1]
    if (rBlock) {
      for (const r of rBlock.matchAll(/<span class="tgme_reaction">[\s\S]*?<b>([^<]+)<\/b><\/i>\s*([\d.,KM]+)/g)) {
        reactions ??= {}
        const e = fixEmoji(r[1].trim())
        reactions[e] = (reactions[e] ?? 0) + num(r[2])
      }
    }
    const author = block.match(/tgme_widget_message_from_author"[^>]*>([^<]+)</)?.[1]
    posts.push({
      id: starts[i].id,
      date,
      views,
      text,
      entities,
      photos,
      videos,
      tooBig,
      replyTo: replyM ? Number(replyM[1]) : null,
      author: author ? decode(author).normalize('NFKC').trim() : null,
      reactions,
    })
  }
  return posts
}

// ---------- комментарии из группы обсуждения ----------
interface WebComment {
  id: number
  date: string
  name: string
  avatar: string | null
  color: number | null
  text: string
  entities: Entity[]
  photos: string[]
  doc: { title: string; size?: string; url: string } | null
  replyTo: number | null
}

/** null — страницу обсуждения не удалось прочитать (тогда ничего не удаляем) */
function parseComments(html: string, channel: string, postId: number): WebComment[] | null {
  const list = html.indexOf('tgme_post_discussion js-message_history')
  if (list < 0) return null
  html = html.slice(list)
  const starts = [...html.matchAll(/data-post-id="(\d+)"/g)].map((m) => ({ id: Number(m[1]), at: m.index! }))
  const out: WebComment[] = []
  for (let i = 0; i < starts.length; i++) {
    // блок начинается чуть раньше data-post-id — берём от него до следующего
    const block = html.slice(starts[i].at, starts[i + 1]?.at ?? html.length)
    const date = block.match(/<time datetime="([^"]+)"/)?.[1]
    if (!date) continue
    const photo = block.match(/tgme_widget_message_user_photo bgcolor(\d)[^>]*>(?:\s*<img src="([^"]+)")?/)
    const nameHtml = block.match(/tgme_widget_message_author_name[^>]*>(?:\s*<span[^>]*class="name[^"]*">)?([\s\S]*?)<\/span>/)?.[1] ?? ''
    const name = htmlToText(nameHtml).text.trim() || 'Участник'
    const reply = block.match(/tgme_widget_message_reply[^"]*"[^>]*data-reply-to="(\d+)"/)
    const textAt = block.search(/<div class="tgme_widget_message_text js-message_text[" ]/)
    const { text, entities } = textAt >= 0 ? htmlToText(innerDiv(block, textAt)) : { text: '', entities: [] }
    const link = `https://t.me/${channel}/${postId}?comment=${starts[i].id}`
    let doc: WebComment['doc'] = null
    const docTitle = block.match(/tgme_widget_message_document_title[^>]*>([^<]*)</)?.[1]
    if (docTitle) {
      doc = { title: decode(docTitle).trim(), size: decode(block.match(/tgme_widget_message_document_extra[^>]*>([^<]*)</)?.[1] ?? '').trim(), url: link }
    } else if (/tgme_widget_message_voice/.test(block)) doc = { title: '🎤 Голосовое сообщение', url: link }
    else if (/tgme_widget_message_video_player|tgme_widget_message_roundvideo/.test(block)) doc = { title: '🎬 Видео', url: link }
    else if (/tgme_widget_message_sticker/.test(block) && !text) doc = { title: '🃏 Стикер', url: link }
    const photos = photosOf(block).map((p) => p.url)
    if (!text && !photos.length && !doc) continue
    out.push({
      id: starts[i].id,
      date,
      name,
      // у людей без фото Telegram отдаёт заглушку-картинку: тогда покажем букву на цветном фоне
      avatar: photo?.[2]?.startsWith("http") ? photo[2] : null,
      color: photo ? Number(photo[1]) : null,
      text,
      entities,
      photos,
      doc,
      replyTo: reply ? Number(reply[1]) : null,
    })
  }
  return out
}

async function save(url: string, path: string, mime: string, upsert = false) {
  const r = await fetch(url)
  if (!r.ok) return null
  const bytes = new Uint8Array(await r.arrayBuffer())
  if (bytes.length > 49 * 1024 * 1024) return null
  const { error } = await db.storage.from('attachments').upload(path, bytes, { contentType: mime, upsert })
  if (error) {
    console.error(error)
    return null
  }
  return db.storage.from('attachments').getPublicUrl(path).data.publicUrl
}

const sha = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 20)

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('channel import')
  const { data: cfg } = await db.rpc('bot_config')
  if (!cfg?.secret || req.headers.get('x-import-key') !== cfg.secret) return new Response('forbidden', { status: 403 })
  const channel: string = (cfg.channel ?? 'DreamWorldNews').replace(/^@/, '')
  const { before, dry, comments = true, commentsOf } = (await req.json().catch(() => ({}))) as {
    before?: number
    dry?: boolean
    comments?: boolean
    commentsOf?: number
  }
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; DreamWorldImport/1.0)', 'Accept-Language': 'ru' }

  // проверка: что видно в комментариях поста, ничего не сохраняя
  if (commentsOf) {
    const w = await fetch(`https://t.me/${channel}/${commentsOf}?embed=1&discussion=1&comments_limit=100`, { headers })
    return Response.json(parseComments(await w.text(), channel, commentsOf) ?? { error: 'no discussion' })
  }

  const page = await fetch(`https://t.me/s/${channel}${before ? `?before=${before}` : ''}`, { headers })
  if (!page.ok) return Response.json({ error: `t.me ${page.status}` }, { status: 502 })
  const posts = parsePage(await page.text(), channel)
  if (dry) return Response.json({ count: posts.length, posts })

  // удалённое на сайте не возвращаем
  const { data: hidden } = await db.rpc('bot_tg_hidden')
  const hiddenPosts = new Set<number>(hidden?.posts ?? [])
  const hiddenComments = new Set<number>(hidden?.comments ?? [])
  // аватарки комментаторов, уже сохранённые раньше
  const avatars = new Map<string, string>()
  const { data: known } = await db.from('post_comments').select('tg_name, tg_avatar').not('tg_avatar', 'is', null)
  for (const k of known ?? []) avatars.set(k.tg_name, k.tg_avatar)

  let imported = 0
  let updated = 0
  let newComments = 0
  for (const p of posts) {
    if (hiddenPosts.has(p.id)) continue
    const link = `https://t.me/${channel}/${p.id}`
    const fields = {
      entities: p.entities.length ? p.entities : null,
      reply_tg: p.replyTo,
      tg_reactions: p.reactions,
      tg_author: p.author,
    }
    // пост уже есть (перенесён раньше или пришёл через бота) — обновляем
    const { data: exists } = await db
      .from('posts')
      .select('id, views, body, media')
      .eq('source', 'telegram')
      .contains('tg_ids', [p.id])
      .limit(1)
      .maybeSingle()
    let postId: string | null = exists?.id ?? null
    if (exists) {
      const note = exists.body.match(/\n*🎬 Видео смотри в канале: \S+$/)?.[0] ?? ''
      // пропорции у уже сохранённых фото и видео — по порядку
      let pi = 0
      let vi = 0
      const media = (exists.media as string[]).map((u) => {
        const video = /#(?:.*&)?video\b/.test(u)
        const src = video ? p.videos[vi++] : p.photos[pi++]
        return withRatio(u, src?.ratio ?? null, video)
      })
      await db
        .from('posts')
        .update({ ...fields, body: (p.text + note).trim().slice(0, 4096), media, views: Math.max(exists.views ?? 0, p.views) })
        .eq('id', exists.id)
      updated++
    } else {
      const media: string[] = []
      for (const ph of p.photos.slice(0, 10)) {
        const s = await save(ph.url, `channel/${crypto.randomUUID()}.jpg`, 'image/jpeg')
        if (s) media.push(withRatio(s, ph.ratio))
      }
      let tooBig = p.tooBig
      for (const v of p.videos.slice(0, 10 - media.length)) {
        const s = await save(v.url, `channel/${crypto.randomUUID()}.mp4`, 'video/mp4')
        if (s) media.push(withRatio(s, v.ratio, true))
        else tooBig = true
      }
      const body = tooBig ? `${p.text}${p.text ? '\n\n' : ''}🎬 Видео смотри в канале: ${link}` : p.text
      const { data: ins, error } = await db
        .from('posts')
        .insert({
          ...fields,
          kind: 'news',
          status: 'published',
          body: body.slice(0, 4096),
          media,
          source: 'telegram',
          tg_key: `web:${p.id}`,
          tg_ids: [p.id],
          tg_url: link,
          views: p.views,
          created_at: p.date,
          published_at: p.date,
        })
        .select('id')
        .single()
      if (error) console.error(error)
      else {
        imported++
        postId = ins.id
      }
    }

    // ---- комментарии к посту ----
    if (!comments || !postId) continue
    const w = await fetch(`https://t.me/${channel}/${p.id}?embed=1&discussion=1&comments_limit=100`, { headers })
    if (!w.ok) continue
    const all = parseComments(await w.text(), channel, p.id)
    if (!all) continue
    const { data: have } = await db
      .from('post_comments')
      .select('id, tg_id, created_at')
      .eq('post_id', postId)
      .not('tg_id', 'is', null)
    const haveIds = new Set((have ?? []).map((h) => Number(h.tg_id)))
    // удалили в Telegram — убираем и с сайта (бот об удалениях не узнаёт).
    // Только если видны все комментарии поста и запись не совсем свежая.
    if (all.length < 100) {
      const seen = new Set(all.map((c) => c.id))
      const old = Date.now() - 15 * 60_000
      const gone = (have ?? []).filter((h) => !seen.has(Number(h.tg_id)) && Date.parse(h.created_at) < old).map((h) => h.id)
      if (gone.length) await db.from('post_comments').delete().in('id', gone)
    }
    const list = all.filter((c) => !hiddenComments.has(c.id))
    for (const c of list) {
      if (haveIds.has(c.id)) continue
      let avatar = avatars.get(c.name) ?? null
      if (!avatar && c.avatar) {
        avatar = await save(c.avatar, `tg-avatars/${await sha(c.name)}.jpg`, 'image/jpeg', true)
        if (avatar) avatars.set(c.name, avatar)
      }
      const media: string[] = []
      for (const ph of c.photos.slice(0, 4)) {
        const s = await save(ph, `channel/comments/${crypto.randomUUID()}.jpg`, 'image/jpeg')
        if (s) media.push(s)
      }
      const { error } = await db.from('post_comments').insert({
        post_id: postId,
        author_id: null,
        body: c.text.slice(0, 4000),
        entities: c.entities.length ? c.entities : null,
        media,
        doc: c.doc,
        tg_id: c.id,
        tg_name: c.name.slice(0, 64),
        tg_avatar: avatar,
        tg_color: c.color,
        reply_tg: c.replyTo,
        created_at: c.date,
      })
      if (error) console.error(error)
      else newComments++
    }
  }
  const oldest = posts.length ? Math.min(...posts.map((p) => p.id)) : null
  return Response.json({ found: posts.length, imported, updated, comments: newComments, next_before: oldest && oldest > 1 ? oldest : null })
})
