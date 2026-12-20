// DreamWorld — Telegram-бот @Dreamworld_tickets_bot
// Supabase Edge Function. Telegram присылает сюда каждое сообщение боту.
//
//  /start            — приветствие и кнопки
//  /start link_КОД   — привязка уведомлений к аккаунту на сайте
//  /stop             — отключить уведомления
//  любое сообщение   — пересылается администрации; ответ (reply) уходит обратно человеку
//
// Группа администрации: добавь бота в группу и отправь там /bind (это может админ сайта,
// подключивший Telegram в профиле). Тогда заявки и сообщения приходят в группу,
// и ответить на них может любой её участник. /unbind — отвязать.
// Ответ на уведомление о заявке становится вопросом игроку в переписке на сайте,
// а ответ игрока боту на этот вопрос — ответом в заявке.
//
// Канал новостей: добавь бота администратором в канал (@DreamWorldNews) —
// новые посты с фото и видео сами появятся в ленте на сайте, правки тоже.
//
// Группа обсуждения канала: бот молча читает комментарии к постам и сразу переносит их на сайт
// (правки тоже). Реакции на посты канала обновляются сразу.
//
// Бот никогда не пишет в канал и в чужие группы: там он только молча читает.
// Пока сайт не открыт для игроков (Админ-панель → Настройки), бот о нём не упоминает.
//
// Токен бота хранится в базе (админ-панель → Настройки), здесь его нет.

import { createClient } from 'npm:@supabase/supabase-js@2'

const SITE = 'https://dreamworld-mc.github.io'
const DISCORD = 'https://discord.gg/xuc9dnG6m9'
const CHANNEL = 'https://t.me/DreamWorldNews'

const DEFAULT_WELCOME = `🫶 Здравствуйте!

Это бот сервера DreamWorld — твоего второго дома.

📝 Заявка на сервер подаётся на сайте: там же видно её статус и вопросы администрации.
🔔 Подключи на сайте уведомления — и я напишу, когда по заявке появятся новости.
✉️ Есть вопрос или проблема? Просто напиши сюда — сообщение получит администрация.

✨ Приятной игры!`

// Приветствие, пока сайт держим в секрете
const QUIET_WELCOME = `🫶 Здравствуйте!

Это бот майнкрафт сервера DreamWorld!

✉️ Есть вопрос, проблема или хочешь на сервер? Просто напиши сюда — сообщение получит администрация, ответ придёт в этот чат.

✨ Приятной игры!`

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

interface Config {
  token: string | null
  secret: string | null
  welcome: string | null
  group: number | null
  discussion: number | null
  channel: string
  site_public: boolean
  admins: number[]
}

type Button = { text: string; url?: string }
type FileRef = { file_id: string; file_size?: number; mime_type?: string; width?: number; height?: number }
type ChannelPost = {
  message_id: number
  date: number
  chat: { id: number; type: string; username?: string }
  media_group_id?: string
  text?: string
  caption?: string
  entities?: Entity[]
  caption_entities?: Entity[]
  author_signature?: string
  photo?: FileRef[]
  video?: FileRef
  animation?: FileRef
  reply_to_message?: { message_id: number; chat?: { id: number } }
}
// Бот может скачать из Telegram файл не больше 20 МБ
const MAX_TG_FILE = 20 * 1024 * 1024
type Msg = {
  message_id: number
  date: number
  chat: { id: number; type: string; title?: string }
  from?: { id: number; is_bot?: boolean; username?: string; first_name?: string; last_name?: string }
  sender_chat?: { id: number; title?: string; username?: string }
  text?: string
  caption?: string
  entities?: Entity[]
  caption_entities?: Entity[]
  reply_to_message?: Msg & { reply_markup?: { inline_keyboard?: Button[][] } }
  new_chat_members?: { id: number }[]
  migrate_to_chat_id?: number
  // группа обсуждения канала
  message_thread_id?: number
  is_automatic_forward?: boolean
  forward_origin?: { type: string; message_id?: number }
  forward_from_message_id?: number
  photo?: FileRef[]
  video?: FileRef
  video_note?: FileRef
  animation?: FileRef
  voice?: FileRef
  audio?: FileRef & { title?: string; file_name?: string }
  document?: FileRef & { file_name?: string }
  sticker?: FileRef & { emoji?: string }
}
type ReactionCount = {
  chat: { id: number; username?: string }
  message_id: number
  reactions: { type: { type: string; emoji?: string }; total_count: number }[]
}

type Entity = { type: string; offset: number; length: number; url?: string }

/** Подпись канала в конце поста («DreamWorld | Новости Сервера 📌») на сайте не нужна */
const SIGNATURE = /\s*DreamWorld\s*\|\s*Новости Сервера\s*(?:📌\s*)?$/u
function stripSignature(text: string, entities: Entity[] | null) {
  const cut = text.replace(SIGNATURE, '').trimEnd()
  if (cut.length === text.length) return { text, entities }
  const kept = (entities ?? [])
    .filter((e) => e.offset < cut.length)
    .map((e) => ({ ...e, length: Math.min(e.length, cut.length - e.offset) }))
    .filter((e) => e.length > 0)
  return { text: cut, entities: kept.length ? kept : null }
}
/** Пропорции в ссылке: сайт заранее оставит место под картинку */
const ratioTag = (f: FileRef) => (f.width && f.height ? `ar=${(f.width / f.height).toFixed(3)}` : '')

/** Эмодзи без «цветного» модификатора — добавим, чтобы сердечко не было чёрным (как при переносе) */
const fixEmoji = (e: string) => {
  if (e.startsWith('❤') && e[1] !== '\uFE0F') e = '❤\uFE0F' + e.slice(1)
  if (['☃', '✍', '🕊'].includes(e)) e += '\uFE0F'
  return e
}
const fmtSize = (n?: number) =>
  !n ? undefined : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`
const sha = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 20)

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** id заявки из кнопки «Открыть заявку» у сообщения бота */
const appIdOf = (m?: Msg['reply_to_message']) => {
  for (const row of m?.reply_markup?.inline_keyboard ?? []) {
    for (const b of row) {
      const id = b.url?.match(/[?&]app=([0-9a-f-]{36})/)?.[1]
      if (id) return id
    }
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('DreamWorld bot is running')

  const { data, error } = await db.rpc('bot_config')
  if (error) return new Response('config error', { status: 500 })
  const cfg = data as Config
  // Telegram присылает секрет, заданный при подключении бота: чужие запросы отбрасываем
  if (!cfg.token || req.headers.get('x-telegram-bot-api-secret-token') !== cfg.secret) {
    return new Response('forbidden', { status: 403 })
  }
  const botId = Number(cfg.token.split(':')[0])

  const tg = async (method: string, body: Record<string, unknown>) => {
    const r = await fetch(`https://api.telegram.org/bot${cfg.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    // deno-lint-ignore no-explicit-any
    return (await r.json()) as { ok: boolean; result?: any }
  }
  const say = (chat: number, text: string, extra: Record<string, unknown> = {}) =>
    tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra })
  const note = (msg: Msg, text: string) =>
    say(msg.chat.id, text, { reply_to_message_id: msg.message_id, disable_notification: true })

  /** Ответ администрации: на уведомление о заявке или на пересланное сообщение человека */
  const staffReply = async (msg: Msg, quiet: boolean) => {
    const reply = msg.reply_to_message!
    const appId = appIdOf(reply)
    if (appId) {
      const text = (msg.text ?? '').trim()
      if (!text) {
        await note(msg, 'В заявку можно написать только текст.')
        return
      }
      const { data: res } = await db.rpc('bot_ask', { p_app: appId, p_body: text, p_from: msg.from?.id ?? 0 })
      const r = (res as string | null) ?? '!error'
      await note(
        msg,
        r === '!closed'
          ? 'Заявка уже рассмотрена — вопрос не отправлен.'
          : r.startsWith('!')
            ? '⚠️ Не получилось отправить вопрос.'
            : `✅ Вопрос отправлен игроку <b>${esc(r)}</b> и сохранён в заявке.`,
      )
      return
    }
    const { data: user } = await db.rpc('bot_find_thread', { p_admin_chat: msg.chat.id, p_admin_msg: reply.message_id })
    if (!user) {
      if (!quiet) await note(msg, 'Не нашёл, кому ответить. Ответь на само пересланное сообщение от человека.')
      return
    }
    const sent = await tg('copyMessage', { chat_id: user, from_chat_id: msg.chat.id, message_id: msg.message_id })
    await note(msg, sent.ok ? '✅ Отправлено' : '⚠️ Не удалось доставить — возможно, человек остановил бота.')
  }

  /** Скачивает файл из Telegram и кладёт в хранилище сайта. Возвращает ссылку или null. */
  const saveFile = async (f: FileRef, ext: string, mime: string, video: boolean, dir = 'channel') => {
    if (f.file_size && f.file_size > MAX_TG_FILE) return null
    const info = await tg('getFile', { file_id: f.file_id })
    if (!info.ok || !info.result?.file_path) return null
    const r = await fetch(`https://api.telegram.org/file/bot${cfg.token}/${info.result.file_path}`)
    if (!r.ok) return null
    const path = `${dir}/${crypto.randomUUID()}.${ext}`
    const { error: upErr } = await db.storage.from('attachments').upload(path, new Uint8Array(await r.arrayBuffer()), {
      contentType: mime,
    })
    if (upErr) {
      console.error(upErr)
      return null
    }
    const url = db.storage.from('attachments').getPublicUrl(path).data.publicUrl
    const tags = [video ? 'video' : '', ratioTag(f)].filter(Boolean)
    return tags.length ? `${url}#${tags.join('&')}` : url
  }

  /** Пост из канала новостей → лента сайта */
  const channelPost = async (post: ChannelPost, edited: boolean) => {
    const { text: body, entities } = stripSignature(
      post.text ?? post.caption ?? '',
      post.entities ?? post.caption_entities ?? null,
    )
    if (edited) {
      await db.rpc('bot_channel_edit', { p_msg_id: post.message_id, p_body: body, p_entities: entities })
      return
    }
    const media: string[] = []
    if (post.photo?.length) {
      const big = post.photo[post.photo.length - 1]
      const url = await saveFile(big, 'jpg', 'image/jpeg', false)
      if (url) media.push(url)
    }
    const link = post.chat.username ? `https://t.me/${post.chat.username}/${post.message_id}` : null
    let text = body
    const vid = post.video ?? post.animation
    if (vid) {
      const url = await saveFile(vid, 'mp4', vid.mime_type ?? 'video/mp4', true)
      if (url) media.push(url)
      // слишком большое видео: оставляем ссылку на пост в канале
      else if (link && !post.media_group_id) text = `${body}${body ? '\n\n' : ''}🎬 Видео смотри в канале: ${link}`
    }
    // посты без текста и без медиа (опросы, файлы, стикеры) не переносим
    if (!text && !media.length && !post.media_group_id) return
    const key = post.media_group_id ? `g${post.chat.id}:${post.media_group_id}` : `m${post.chat.id}:${post.message_id}`
    await db.rpc('bot_channel_post', {
      p_key: key,
      p_msg_id: post.message_id,
      p_body: text,
      p_entities: entities,
      p_media: media,
      p_url: link,
      p_date: new Date(post.date * 1000).toISOString(),
    })
    // ответ на другой пост канала (на сайте над ним будет цитата) и подпись автора
    const reply = post.reply_to_message
    const extra: Record<string, unknown> = {}
    if (reply && (!reply.chat || reply.chat.id === post.chat.id)) extra.reply_tg = reply.message_id
    if (post.author_signature) extra.tg_author = post.author_signature
    if (Object.keys(extra).length) await db.from('posts').update(extra).eq('tg_key', key)
  }

  /** Аватарка автора комментария: сохраняем один раз на имя, как и при переносе со страницы канала */
  const avatarOf = async (name: string, user?: number, chat?: number) => {
    const { data: known } = await db.rpc('bot_known_avatar', { p_name: name })
    if (known) return known as string
    let fileId: string | undefined
    if (chat) fileId = (await tg('getChat', { chat_id: chat })).result?.photo?.small_file_id
    else if (user) {
      const sizes = (await tg('getUserProfilePhotos', { user_id: user, limit: 1 })).result?.photos?.[0] as FileRef[] | undefined
      fileId = sizes?.[Math.min(1, sizes.length - 1)]?.file_id
    }
    if (!fileId) return null
    const info = await tg('getFile', { file_id: fileId })
    if (!info.ok || !info.result?.file_path) return null
    const r = await fetch(`https://api.telegram.org/file/bot${cfg.token}/${info.result.file_path}`)
    if (!r.ok) return null
    const path = `tg-avatars/${await sha(name)}.jpg`
    const { error: upErr } = await db.storage
      .from('attachments')
      .upload(path, new Uint8Array(await r.arrayBuffer()), { contentType: 'image/jpeg', upsert: true })
    return upErr ? null : db.storage.from('attachments').getPublicUrl(path).data.publicUrl
  }

  /** Сообщение в группе обсуждения канала → комментарий к посту на сайте. В группу бот ничего не пишет. */
  const discussion = async (msg: Msg, edited: boolean) => {
    const postOf = (m?: Msg) => (m?.is_automatic_forward ? (m.forward_origin?.message_id ?? m.forward_from_message_id ?? null) : null)
    // пост канала переслан в группу — запоминаем, к какому посту его ветка комментариев
    if (msg.is_automatic_forward) {
      const tgId = postOf(msg)
      if (tgId) await db.rpc('bot_thread', { p_chat: msg.chat.id, p_msg: msg.message_id, p_post_tg: tgId })
      return
    }
    const reply = msg.reply_to_message
    const postTg = postOf(reply)
    if (reply && postTg) await db.rpc('bot_thread', { p_chat: msg.chat.id, p_msg: reply.message_id, p_post_tg: postTg })
    const { data: target } = await db.rpc('bot_comment_target', {
      p_thread: msg.message_thread_id ?? null,
      p_post_tg: postTg,
      p_reply_to: reply && !postTg ? reply.message_id : null,
      p_tg_id: msg.message_id,
    })
    // обычная переписка в группе (не комментарий к посту) на сайт не попадает
    if (!target) return
    const body = (msg.text ?? msg.caption ?? '').slice(0, 4000)
    const ents = msg.entities ?? msg.caption_entities ?? null
    if (edited) {
      await db
        .from('post_comments')
        .update({ body, entities: ents?.length ? ents : null })
        .eq('post_id', target.post_id)
        .eq('tg_id', msg.message_id)
      return
    }
    const link = `${CHANNEL}/${target.post_tg}?comment=${msg.message_id}`
    let doc: { title: string; size?: string; url: string } | null = null
    if (msg.document) doc = { title: msg.document.file_name ?? 'Файл', size: fmtSize(msg.document.file_size), url: link }
    else if (msg.voice) doc = { title: '🎤 Голосовое сообщение', url: link }
    else if (msg.audio) doc = { title: `🎵 ${msg.audio.title ?? msg.audio.file_name ?? 'Аудио'}`, size: fmtSize(msg.audio.file_size), url: link }
    else if (msg.video || msg.video_note || msg.animation) doc = { title: '🎬 Видео', url: link }
    else if (msg.sticker && !body) doc = { title: `${msg.sticker.emoji ?? '🃏'} Стикер`, url: link }
    const media: string[] = []
    if (msg.photo?.length) {
      const url = await saveFile(msg.photo[msg.photo.length - 1], 'jpg', 'image/jpeg', false, 'channel/comments')
      if (url) media.push(url)
    }
    if (!body && !media.length && !doc) return
    const sc = msg.sender_chat
    const name = (sc ? (sc.title ?? sc.username) : [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ')) || 'Участник'
    // цвет имени как в Telegram: по номеру пользователя или чата
    const peer = Math.abs(Number(String(sc?.id ?? msg.from?.id ?? 0).replace(/^-100/, '')))
    const { error: insErr } = await db.from('post_comments').upsert(
      {
        post_id: target.post_id,
        author_id: null,
        body,
        entities: ents?.length ? ents : null,
        media,
        doc,
        tg_id: msg.message_id,
        tg_name: name.slice(0, 64),
        tg_avatar: await avatarOf(name, sc ? undefined : msg.from?.id, sc?.id),
        tg_color: peer % 7,
        reply_tg: reply && !postTg ? reply.message_id : null,
        created_at: new Date(msg.date * 1000).toISOString(),
      },
      { onConflict: 'post_id,tg_id', ignoreDuplicates: true },
    )
    if (insErr) console.error(insErr)
  }

  try {
    const update = await req.json()
    // реакции подписчиков на пост канала
    const rc: ReactionCount | undefined = update.message_reaction_count
    if (rc) {
      if (rc.chat.username?.toLowerCase() === cfg.channel.replace(/^@/, '').toLowerCase()) {
        const counts: Record<string, number> = {}
        for (const r of rc.reactions) {
          if (r.type.type === 'emoji' && r.type.emoji) counts[fixEmoji(r.type.emoji)] = r.total_count
        }
        await db
          .from('posts')
          .update({ tg_reactions: Object.keys(counts).length ? counts : null })
          .eq('source', 'telegram')
          .contains('tg_ids', [rc.message_id])
      }
      return new Response('ok')
    }
    // правки сообщений нужны только в группе обсуждения
    if (update.edited_message) {
      const em: Msg = update.edited_message
      if (cfg.discussion && em.chat.id === cfg.discussion) await discussion(em, true)
      return new Response('ok')
    }
    const cp: ChannelPost | undefined = update.channel_post ?? update.edited_channel_post
    if (cp) {
      if (cp.chat.username?.toLowerCase() === cfg.channel.replace(/^@/, '').toLowerCase()) {
        await channelPost(cp, Boolean(update.edited_channel_post))
      }
      return new Response('ok')
    }
    const msg: Msg | undefined = update.message
    if (!msg) return new Response('ok')
    const chat = msg.chat.id
    // команды в группах приходят как /bind@имя_бота
    const text = (msg.text ?? '').trim().replace(/^(\/\w+)@\w+/, '$1')

    // ================= группы =================
    if (msg.chat.type !== 'private') {
      // группа обсуждения канала: только молча читаем комментарии
      if (cfg.discussion && chat === cfg.discussion && chat !== cfg.group) {
        await discussion(msg, false)
        return new Response('ok')
      }
      if (msg.migrate_to_chat_id && chat === cfg.group) {
        await db.rpc('bot_migrate_group', { p_old: chat, p_new: msg.migrate_to_chat_id })
        return new Response('ok')
      }
      if (text === '/bind' || text === '/unbind') {
        const bind = text === '/bind'
        const { data: ok, error: err } = await db.rpc(bind ? 'bot_set_group' : 'bot_unset_group', {
          p_chat: chat,
          p_from: msg.from?.id ?? 0,
          ...(bind ? { p_title: msg.chat.title ?? 'Группа' } : {}),
        })
        // чужим людям и в чужих группах бот ничего не отвечает
        if (err) console.error(err)
        if (ok) {
          await note(
            msg,
            bind
              ? '✅ Группа подключена. Сюда будут приходить заявки и сообщения боту.\n\nЧтобы ответить человеку или задать вопрос по заявке — ответь (reply) на сообщение бота.'
              : '🔕 Группа отключена. Уведомления снова пойдут администраторам в личку.',
          )
        }
        return new Response('ok')
      }
      // в группе администрации реагируем только на ответы на сообщения бота
      if (chat === cfg.group && msg.reply_to_message?.from?.id === botId && !msg.from?.is_bot) {
        await staffReply(msg, true)
      }
      return new Response('ok')
    }

    // ================= личные сообщения =================
    const isAdmin = cfg.admins.includes(chat)

    if (text.startsWith('/start')) {
      const arg = text.split(/\s+/)[1] ?? ''
      if (arg.startsWith('link_')) {
        const { data: nick } = await db.rpc('bot_link', {
          p_code: arg.slice(5),
          p_chat: chat,
          p_username: msg.from?.username ?? '',
        })
        await say(
          chat,
          nick
            ? `🔔 Готово, <b>${esc(nick as string)}</b>! Теперь я напишу, когда по заявке появятся новости.\n\nОтключить: /stop`
            : '⏳ Ссылка устарела. Открой сайт и нажми «Подключить» ещё раз.',
        )
        return new Response('ok')
      }
      const social = [
        { text: '💬 Discord', url: DISCORD },
        { text: '📢 Канал', url: CHANNEL },
      ]
      await say(chat, esc(cfg.site_public ? cfg.welcome || DEFAULT_WELCOME : QUIET_WELCOME), {
        reply_markup: {
          inline_keyboard: cfg.site_public
            ? [
                [{ text: '📝 Подать заявку', url: `${SITE}/register` }],
                [
                  { text: '🌐 Сайт', url: SITE },
                  { text: '📜 Конституция', url: `${SITE}/rules` },
                ],
                social,
              ]
            : [social],
        },
      })
      return new Response('ok')
    }

    if (text === '/stop') {
      const { data: had } = await db.rpc('bot_unlink', { p_chat: chat })
      await say(chat, had ? '🔕 Уведомления отключены. Включить снова можно на сайте.' : 'Уведомления и так не подключены.')
      return new Response('ok')
    }

    const replyFromBot = msg.reply_to_message?.from?.id === botId ? msg.reply_to_message : undefined

    // администратор отвечает в личке (когда группа не подключена)
    if (isAdmin && replyFromBot) {
      await staffReply(msg, false)
      return new Response('ok')
    }

    // игрок отвечает на вопрос по заявке
    const appId = appIdOf(replyFromBot)
    if (appId && msg.text) {
      const { data: ok } = await db.rpc('bot_player_reply', { p_chat: chat, p_app: appId, p_body: msg.text })
      if (ok) {
        await note(msg, '✅ Ответ добавлен в заявку. Администрация его увидит.')
        return new Response('ok')
      }
    }

    // ---- сообщение от человека → администрации ----
    const staff = cfg.group ? [cfg.group] : cfg.admins
    if (!staff.length) {
      await say(chat, 'Администрация пока не подключила уведомления. Напиши, пожалуйста, @mrgr1zz.')
      return new Response('ok')
    }
    const { data: nick } = await db.rpc('bot_nickname', { p_chat: chat })
    const who = [
      msg.from?.first_name,
      msg.from?.last_name,
      msg.from?.username ? `@${msg.from.username}` : null,
      nick ? `· ник на сайте: ${nick}` : null,
    ]
      .filter(Boolean)
      .join(' ')
    for (const to of staff) {
      const head = await say(to, `✉️ <b>${esc(who || 'Сообщение')}</b>`, { disable_notification: true })
      const fwd = await tg('forwardMessage', { chat_id: to, from_chat_id: chat, message_id: msg.message_id })
      for (const m of [head, fwd]) {
        if (m.ok && m.result) {
          await db.rpc('bot_save_thread', { p_admin_chat: to, p_admin_msg: m.result.message_id, p_user_chat: chat })
        }
      }
    }
    await say(chat, '✉️ Сообщение передано администрации. Ответ придёт сюда.', { disable_notification: true })
  } catch (e) {
    console.error(e)
  }
  return new Response('ok')
})
