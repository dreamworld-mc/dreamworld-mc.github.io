// DreamWorld — Telegram-бот @Dreamworld_tickets_bot
// Supabase Edge Function. Telegram присылает сюда каждое сообщение боту.
//
//  /start            — приветствие и кнопки
//  /start link_КОД   — привязка уведомлений к аккаунту на сайте
//  /stop             — отключить уведомления
//  любое сообщение   — пересылается администраторам; ответ админа (reply) уходит обратно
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

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

interface Config {
  token: string | null
  secret: string | null
  welcome: string | null
  admins: number[]
}

type Msg = {
  message_id: number
  chat: { id: number; type: string }
  from?: { username?: string; first_name?: string; last_name?: string }
  text?: string
  reply_to_message?: { message_id: number }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('DreamWorld bot is running')

  const { data, error } = await db.rpc('bot_config')
  if (error) return new Response('config error', { status: 500 })
  const cfg = data as Config
  // Telegram присылает секрет, заданный при подключении бота: чужие запросы отбрасываем
  if (!cfg.token || req.headers.get('x-telegram-bot-api-secret-token') !== cfg.secret) {
    return new Response('forbidden', { status: 403 })
  }

  const tg = async (method: string, body: Record<string, unknown>) => {
    const r = await fetch(`https://api.telegram.org/bot${cfg.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return (await r.json()) as { ok: boolean; result?: { message_id: number } }
  }
  const say = (chat: number, text: string, extra: Record<string, unknown> = {}) =>
    tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra })

  try {
    const update = await req.json()
    const msg: Msg | undefined = update.message
    if (!msg || msg.chat.type !== 'private') return new Response('ok')
    const chat = msg.chat.id
    const text = (msg.text ?? '').trim()
    const isAdmin = cfg.admins.includes(chat)

    // ---- команды ----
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
            : '⏳ Ссылка устарела. Открой сайт и нажми «Получать уведомления в Telegram» ещё раз.',
        )
        return new Response('ok')
      }
      await say(chat, esc(cfg.welcome || DEFAULT_WELCOME), {
        reply_markup: {
          inline_keyboard: [
            [{ text: '📝 Подать заявку', url: `${SITE}/register` }],
            [
              { text: '🌐 Сайт', url: SITE },
              { text: '📜 Конституция', url: `${SITE}/rules` },
            ],
            [
              { text: '💬 Discord', url: DISCORD },
              { text: '📢 Канал', url: CHANNEL },
            ],
          ],
        },
      })
      return new Response('ok')
    }

    if (text === '/stop') {
      const { data: had } = await db.rpc('bot_unlink', { p_chat: chat })
      await say(chat, had ? '🔕 Уведомления отключены. Включить снова можно на сайте.' : 'Уведомления и так не подключены.')
      return new Response('ok')
    }

    // ---- администратор отвечает игроку ----
    if (isAdmin) {
      const replyTo = msg.reply_to_message?.message_id
      if (!replyTo) {
        await say(chat, 'Чтобы ответить человеку, нажми «Ответить» на его пересланное сообщение.')
        return new Response('ok')
      }
      const { data: user } = await db.rpc('bot_find_thread', { p_admin_chat: chat, p_admin_msg: replyTo })
      if (!user) {
        await say(chat, 'Не нашёл, кому ответить. Ответь на само пересланное сообщение от человека.')
        return new Response('ok')
      }
      const sent = await tg('copyMessage', { chat_id: user, from_chat_id: chat, message_id: msg.message_id })
      await say(chat, sent.ok ? '✅ Отправлено' : '⚠️ Не удалось доставить — возможно, человек остановил бота.', {
        reply_to_message_id: msg.message_id,
        disable_notification: true,
      })
      return new Response('ok')
    }

    // ---- сообщение от человека → администраторам ----
    if (!cfg.admins.length) {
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
    for (const admin of cfg.admins) {
      const head = await say(admin, `✉️ <b>${esc(who || 'Сообщение')}</b>`, { disable_notification: true })
      const fwd = await tg('forwardMessage', { chat_id: admin, from_chat_id: chat, message_id: msg.message_id })
      for (const m of [head, fwd]) {
        if (m.ok && m.result) {
          await db.rpc('bot_save_thread', { p_admin_chat: admin, p_admin_msg: m.result.message_id, p_user_chat: chat })
        }
      }
    }
    await say(chat, '✉️ Сообщение передано администрации. Ответ придёт сюда.', { disable_notification: true })
  } catch (e) {
    console.error(e)
  }
  return new Response('ok')
})
