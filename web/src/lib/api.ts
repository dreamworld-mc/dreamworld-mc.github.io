// Работа с заявками, игроками и настройками.
// Если Supabase не подключён — всё хранится в браузере (демо-режим), чтобы можно было
// пройти весь путь: подать заявку → одобрить её в админ-панели → войти в кабинет.
import { supabase } from './supabase'
import type { Application, ApplicationMessage, PlayerStatus, Profile, Role } from './types'

/** Ник владельца сервера — у него сразу есть админ-панель */
export const OWNER_NICK = 'mrgr1zzx'

/**
 * Supabase требует почту, но игрокам она не нужна: входим по нику.
 * Почта собирается из ника и нигде не используется (письма не отправляются).
 */
export const nickToEmail = (nick: string) => `${nick.toLowerCase()}@players.dreamworld-mc.github.io`

export interface ApplicationInput {
  plans: string
  about: string
  files: File[]
  /** уже загруженные скриншоты, которые нужно оставить */
  keep?: string[]
}

// ---------------- Демо-база в localStorage ----------------

interface DemoDb {
  profiles: Profile[]
  applications: Application[]
  messages: ApplicationMessage[]
  settings: Record<string, string>
}

const DB_KEY = 'dw-demo-db-v3'
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

function seed(): DemoDb {
  const p = (nickname: string, role: Role, status: PlayerStatus, ago: number): Profile => ({
    id: nickname.toLowerCase(),
    nickname,
    role,
    status,
    minecraft_uuid: null,
    linked_at: null,
    created_at: day(ago),
  })
  const app = (nick: string, plans: string, about: string, ago: number): Application => ({
    id: `app-${nick.toLowerCase()}`,
    profile_id: nick.toLowerCase(),
    plans,
    about,
    attachments: [],
    status: 'pending',
    reviewed_at: null,
    player_seen_at: day(ago),
    created_at: day(ago),
    updated_at: day(ago),
  })
  return {
    profiles: [
      { ...p(OWNER_NICK, 'admin', 'approved', 30), city_id: 'c-spawn' },
      { ...p('Steve', 'moderator', 'approved', 20), city_id: 'c-mill' },
      { ...p('Notch_Fan', 'player', 'approved', 12), city_id: 'c-pine' },
      { ...p('Griefer228', 'player', 'banned', 9), ban_reason: 'Гриф чужого дома на спавне' },
      p('Alex_Builder', 'player', 'pending', 1),
      p('KotNaKryshe', 'player', 'pending', 0),
    ],
    applications: [
      {
        ...app(
          'Alex_Builder',
          'Увидел пост в Telegram у знакомого. Хочу построить небольшой город у моря и открыть там магазин с редстоуном.',
          'Мне 17, играю с 2016 года. Люблю строить в средневековом стиле, неплохо разбираюсь в фермах и механизмах.',
          1,
        ),
        status: 'question',
        updated_at: day(0.5),
      },
      app(
        'KotNaKryshe',
        'Позвал друг, он уже играет на сервере. Планирую вступить в его город и помочь с дорогами в Аду.',
        'Учусь в колледже, в Minecraft в основном строю и исследую. Могу помочь новичкам и с ресурсами для общих ферм.',
        0,
      ),
    ],
    messages: [
      {
        id: 'msg-1',
        application_id: 'app-alex_builder',
        from_admin: true,
        body: 'Привет! А какие постройки тебе больше всего нравится делать? Можешь скинуть пример?',
        created_at: day(0.5),
      },
    ],
    settings: {},
  }
}

function readDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) return JSON.parse(raw) as DemoDb
  } catch {
    /* повреждённые данные — начнём заново */
  }
  const db = seed()
  writeDb(db)
  return db
}
function writeDb(db: DemoDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db))
}

// В демо картинки сохраняем как data-URL (уменьшенными, чтобы влезли в localStorage)
async function fileToSmallDataUrl(file: File, max = 720): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.75)
}

export const demo = {
  findProfile(nick: string) {
    return readDb().profiles.find((p) => p.nickname.toLowerCase() === nick.toLowerCase()) ?? null
  },
  getProfile(id: string) {
    return readDb().profiles.find((p) => p.id === id) ?? null
  },
  createProfile(nick: string): Profile {
    const db = readDb()
    const owner = nick.toLowerCase() === OWNER_NICK
    const profile: Profile = {
      id: nick.toLowerCase(),
      nickname: nick,
      role: owner ? 'admin' : 'player',
      status: owner ? 'approved' : 'pending',
      minecraft_uuid: null,
      linked_at: null,
      created_at: new Date().toISOString(),
    }
    db.profiles.push(profile)
    writeDb(db)
    return profile
  },
  updateProfile(id: string, patch: Partial<Profile>) {
    const db = readDb()
    db.profiles = db.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p))
    writeDb(db)
  },
  cityPeople(cityId: string) {
    return readDb().profiles.filter((p) => p.city_id === cityId && p.status === 'approved')
  },
  reset() {
    localStorage.removeItem(DB_KEY)
  },
}

// ---------------- Общие функции ----------------

export async function nicknameTaken(nick: string) {
  if (!supabase) return demo.findProfile(nick) !== null
  const { data } = await supabase.rpc('nickname_taken', { nick })
  return Boolean(data)
}

export const MAX_ATTACHMENTS = 10
export const MAX_IMAGE_MB = 10
export const MAX_VIDEO_MB = 50

/** Ссылка ведёт на видео? (по расширению или по метке #video в конце ссылки) */
export const isVideoUrl = (url: string) => /\.(mp4|webm|mov)(\?|#|$)/i.test(url) || /#(?:[^#]*&)?video(?:&|$)/.test(url)

/** Пропорции картинки (ширина / высота), если они записаны в ссылке: …#ar=1.778 */
export const mediaRatio = (url: string) => {
  const m = url.match(/[#&]ar=([\d.]+)/)
  const r = m ? parseFloat(m[1]) : NaN
  return Number.isFinite(r) && r > 0 ? r : null
}

/** Узнаём размеры фото или видео до загрузки — чтобы лента заранее оставила под них место */
function measure(f: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(f)
    const done = (r: number | null) => {
      URL.revokeObjectURL(url)
      resolve(r && Number.isFinite(r) ? r : null)
    }
    setTimeout(() => done(null), 4000)
    if (f.type.startsWith('video/')) {
      const v = document.createElement('video')
      v.preload = 'metadata'
      v.onloadedmetadata = () => done(v.videoWidth / v.videoHeight)
      v.onerror = () => done(null)
      v.src = url
    } else {
      const img = new Image()
      img.onload = () => done(img.naturalWidth / img.naturalHeight)
      img.onerror = () => done(null)
      img.src = url
    }
  })
}
const tagged = (url: string, video: boolean, ratio: number | null) => {
  const tags = [video ? 'video' : '', ratio ? `ar=${ratio.toFixed(3)}` : ''].filter(Boolean)
  return tags.length ? `${url}#${tags.join('&')}` : url
}

export async function uploadAttachments(userId: string, files: File[]) {
  if (!supabase) {
    // демо: фото сохраняем уменьшенными, видео — только до перезагрузки страницы
    return Promise.all(
      files.map(async (f) =>
        f.type.startsWith('video/') ? tagged(URL.createObjectURL(f), true, await measure(f)) : fileToSmallDataUrl(f),
      ),
    )
  }
  const urls: string[] = []
  for (const [i, f] of files.entries()) {
    const ext = (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
    const path = `${userId}/${Date.now()}-${i}.${ext}`
    const { error } = await supabase.storage.from('attachments').upload(path, f, { contentType: f.type })
    if (error) throw new Error(`Не удалось загрузить «${f.name}»: ${error.message}`)
    const url = supabase.storage.from('attachments').getPublicUrl(path).data.publicUrl
    urls.push(tagged(url, f.type.startsWith('video/'), await measure(f)))
  }
  return urls
}

/** Отправить (или повторно отправить) заявку от вошедшего игрока */
export async function submitApplication(userId: string, input: ApplicationInput) {
  const keep = input.keep ?? []
  const attachments = [...keep, ...(await uploadAttachments(userId, input.files.slice(0, MAX_ATTACHMENTS - keep.length)))]
  if (!supabase) {
    const db = readDb()
    const now = new Date().toISOString()
    const prev = db.applications.find((a) => a.profile_id === userId)
    const next: Application = {
      id: prev?.id ?? `app-${userId}`,
      profile_id: userId,
      plans: input.plans,
      about: input.about,
      attachments,
      status: 'pending',
      reviewed_at: null,
      player_seen_at: now,
      created_at: prev?.created_at ?? now,
      updated_at: now,
    }
    db.applications = [next, ...db.applications.filter((a) => a.profile_id !== userId)]
    db.profiles = db.profiles.map((p) => (p.id === userId ? { ...p, status: 'pending' } : p))
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('submit_application', {
    p_plans: input.plans,
    p_about: input.about,
    p_attachments: attachments,
  })
  if (error) throw new Error(error.message)
}

export async function getMyApplication(userId: string): Promise<Application | null> {
  if (!supabase) return readDb().applications.find((a) => a.profile_id === userId) ?? null
  const { data } = await supabase.from('applications').select('*').eq('profile_id', userId).maybeSingle()
  return (data as Application) ?? null
}

// ---------------- Админ-панель ----------------

export async function listApplications(): Promise<Application[]> {
  if (!supabase) {
    const db = readDb()
    return db.applications
      .map((a) => ({ ...a, profile: { nickname: db.profiles.find((p) => p.id === a.profile_id)?.nickname ?? '?' } }))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  }
  const { data, error } = await supabase
    .from('applications')
    .select('*, profile:profiles(nickname)')
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data as unknown as Application[]) ?? []
}

function demoAddMessage(db: DemoDb, applicationId: string, fromAdmin: boolean, body: string) {
  db.messages.push({
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    application_id: applicationId,
    from_admin: fromAdmin,
    body: body.trim(),
    created_at: new Date().toISOString(),
  })
}

/** Решение по заявке. Сообщение (по желанию) попадёт в переписку с игроком. */
export async function reviewApplication(id: string, approve: boolean, message: string) {
  if (!supabase) {
    const db = readDb()
    const status = approve ? 'approved' : 'rejected'
    const app = db.applications.find((a) => a.id === id)
    if (!app) return
    if (app.status === 'approved' || (app.status === 'rejected' && !approve)) throw new Error('Решение уже принято')
    if (message.trim()) demoAddMessage(db, id, true, message)
    const now = new Date().toISOString()
    Object.assign(app, { status, reviewed_at: now, updated_at: now })
    db.profiles = db.profiles.map((p) => (p.id === app.profile_id && p.status !== 'banned' ? { ...p, status } : p))
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('review_application', { p_id: id, p_approve: approve, p_message: message })
  if (error) throw new Error(error.message)
}

// ---------------- Переписка по заявке ----------------

export async function listMessages(applicationId: string): Promise<ApplicationMessage[]> {
  if (!supabase) return readDb().messages.filter((m) => m.application_id === applicationId)
  const { data, error } = await supabase
    .from('application_messages')
    .select('id,application_id,from_admin,body,created_at')
    .eq('application_id', applicationId)
    .order('created_at')
  if (error) throw new Error(error.message)
  return (data as ApplicationMessage[]) ?? []
}

/** Админ задаёт вопрос — заявка переходит в статус «ждём ответа игрока» */
export async function askApplicant(applicationId: string, body: string) {
  if (!supabase) {
    const db = readDb()
    demoAddMessage(db, applicationId, true, body)
    const app = db.applications.find((a) => a.id === applicationId)
    if (app && (app.status === 'pending' || app.status === 'question')) {
      app.status = 'question'
      app.updated_at = new Date().toISOString()
    }
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('ask_applicant', { p_id: applicationId, p_body: body })
  if (error) throw new Error(error.message)
}

/** Игрок отвечает администрации */
export async function replyApplication(userId: string, body: string) {
  if (!supabase) {
    const db = readDb()
    const app = db.applications.find((a) => a.profile_id === userId)
    if (!app) return
    demoAddMessage(db, app.id, false, body)
    const now = new Date().toISOString()
    Object.assign(app, { status: 'pending', updated_at: now, player_seen_at: now })
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('reply_application', { p_body: body })
  if (error) throw new Error(error.message)
}

/** Игрок прочитал переписку */
export async function markApplicationSeen(userId: string) {
  if (!supabase) {
    const db = readDb()
    const app = db.applications.find((a) => a.profile_id === userId)
    if (app) app.player_seen_at = new Date().toISOString()
    writeDb(db)
    return
  }
  await supabase.rpc('mark_application_seen')
}

export async function listPlayers(): Promise<Profile[]> {
  if (!supabase) return [...readDb().profiles].sort((a, b) => a.nickname.localeCompare(b.nickname))
  const { data, error } = await supabase.from('profiles').select('*').order('nickname')
  if (error) throw new Error(error.message)
  return (data as Profile[]) ?? []
}

function demoPlayerUpdate(id: string, check: (p: Profile) => boolean, patch: Partial<Profile>, err: string) {
  const db = readDb()
  const p = db.profiles.find((x) => x.id === id)
  if (!p || !check(p)) throw new Error(err)
  Object.assign(p, patch)
  writeDb(db)
}

/** Роль — только для принятых игроков */
export async function setRole(id: string, role: Role) {
  if (!supabase) return demoPlayerUpdate(id, (p) => p.status === 'approved', { role }, 'Роль можно выдать только принятому игроку')
  const { error } = await supabase.rpc('admin_set_role', { p_id: id, p_role: role })
  if (error) throw new Error(error.message)
}

/** Блокировка — только принятых игроков, роль сбрасывается до «игрока» */
export async function banPlayer(id: string, reason: string) {
  if (!supabase)
    return demoPlayerUpdate(
      id,
      (p) => p.status === 'approved',
      { status: 'banned', role: 'player', ban_reason: reason.trim() || null },
      'Заблокировать можно только принятого игрока',
    )
  const { error } = await supabase.rpc('admin_ban', { p_id: id, p_reason: reason })
  if (error) throw new Error(error.message)
}

export async function unbanPlayer(id: string) {
  if (!supabase)
    return demoPlayerUpdate(id, (p) => p.status === 'banned', { status: 'approved', ban_reason: null }, 'Игрок не заблокирован')
  const { error } = await supabase.rpc('admin_unban', { p_id: id })
  if (error) throw new Error(error.message)
}

/** Какие настройки заданы (значения не возвращаются — их видно только в базе) */
export async function getSettings(): Promise<Record<string, boolean>> {
  if (!supabase) {
    const s = readDb().settings
    return { discord_webhook: Boolean(s.discord_webhook) }
  }
  const { data, error } = await supabase.rpc('admin_settings')
  if (error) throw new Error(error.message)
  return Object.fromEntries(((data as { key: string; is_set: boolean }[]) ?? []).map((r) => [r.key, r.is_set]))
}

export async function setSetting(key: string, value: string) {
  if (!supabase) {
    const db = readDb()
    if (value.trim()) db.settings[key] = value.trim()
    else delete db.settings[key]
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('admin_set_setting', { p_key: key, p_value: value })
  if (error) throw new Error(error.message)
}

export async function testWebhook() {
  if (!supabase) throw new Error('В демо-режиме уведомления не отправляются — сначала подключи базу данных.')
  const { error } = await supabase.rpc('admin_test_webhook')
  if (error) throw new Error(error.message)
}

// ---------------- Профиль ----------------

// Ошибки из базы — понятным языком
const DB_ERRORS: [RegExp, string][] = [
  [/nickname taken/, 'Этот ник уже занят'],
  [/bad nickname/, 'Ник: от 3 до 16 символов — латиница, цифры и _'],
  [/too often/, 'После одобрения заявки ник можно менять не чаще раза в 30 дней'],
  [/linked to game/, 'Аккаунт привязан к игре — ник берётся оттуда'],
  [/banned/, 'Аккаунт заблокирован'],
]
const dbError = (msg: string) => new Error(DB_ERRORS.find(([re]) => re.test(msg))?.[1] ?? msg)

/** Служебная почта аккаунта по нику (после смены ника почта остаётся прежней) */
export async function loginEmail(nick: string) {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('login_email', { nick })
  if (error) return null
  return (data as string | null) ?? null
}

export async function changeNickname(userId: string, nick: string) {
  if (!supabase) {
    const db = readDb()
    if (db.profiles.some((p) => p.id !== userId && p.nickname.toLowerCase() === nick.toLowerCase())) throw dbError('nickname taken')
    db.profiles = db.profiles.map((p) => (p.id === userId ? { ...p, nickname: nick, nickname_changed_at: new Date().toISOString() } : p))
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('change_nickname', { p_nick: nick })
  if (error) throw dbError(error.message)
}

export async function adminRename(id: string, nick: string) {
  if (!supabase) return changeNickname(id, nick)
  const { error } = await supabase.rpc('admin_rename', { p_id: id, p_nick: nick })
  if (error) throw dbError(error.message)
}

export async function updateProfile(userId: string, bio: string, discord: string) {
  if (!supabase) {
    const db = readDb()
    db.profiles = db.profiles.map((p) => (p.id === userId ? { ...p, bio: bio.trim() || null, discord: discord.trim() || null } : p))
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('update_profile', { p_bio: bio, p_discord: discord })
  if (error) throw dbError(error.message)
}

export async function changePassword(password: string) {
  if (!supabase) throw new Error('В демо-режиме пароля нет')
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    if (/different from the old/i.test(error.message)) throw new Error('Новый пароль совпадает со старым')
    throw new Error('Не удалось сменить пароль: ' + error.message)
  }
}

// ---------------- Telegram ----------------

export interface TelegramLink {
  username: string | null
  linked_at: string
}

export async function getMyTelegram(userId: string): Promise<TelegramLink | null> {
  if (!supabase) return null
  const { data } = await supabase.from('telegram_links').select('username,linked_at').eq('profile_id', userId).maybeSingle()
  return (data as TelegramLink) ?? null
}

/** Ссылка на бота с одноразовым кодом привязки */
export async function createTelegramLink(bot: string) {
  if (!supabase) throw new Error('В демо-режиме Telegram не подключается')
  const { data, error } = await supabase.rpc('create_telegram_link')
  if (error) throw new Error(error.message)
  return `https://t.me/${bot}?start=link_${data as string}`
}

export async function telegramUnlink() {
  if (!supabase) return
  const { error } = await supabase.rpc('telegram_unlink')
  if (error) throw new Error(error.message)
}

export async function adminSetupTelegram(token: string) {
  if (!supabase) throw new Error('В демо-режиме бот не подключается')
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/telegram-bot`
  // пустой токен — переподключить бота с уже сохранённым токеном
  const { error } = await supabase.rpc('admin_setup_telegram', { p_token: token.trim() || null, p_webhook_url: url })
  if (error) throw new Error(/bad token/.test(error.message) ? 'Это не похоже на токен бота. Скопируй его из @BotFather целиком.' : error.message)
}

export async function adminTelegramStatus(): Promise<{
  state: 'none' | 'waiting' | 'ok' | 'error'
  detail?: string
  group?: string | null
}> {
  if (!supabase) return { state: 'none' }
  const { data, error } = await supabase.rpc('admin_telegram_status')
  if (error) throw new Error(error.message)
  return data
}

export interface TelegramCheck {
  state: 'waiting' | 'done'
  admin_linked: boolean
  info?: { url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }
  error?: string
}

/** Спрашивает у Telegram, доходят ли сообщения до функции бота */
export async function adminTelegramCheck(): Promise<TelegramCheck> {
  if (!supabase) return { state: 'done', admin_linked: false }
  const { error } = await supabase.rpc('admin_telegram_check')
  if (error) throw new Error(error.message)
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    const { data, error: e2 } = await supabase.rpc('admin_telegram_check_result')
    if (e2) throw new Error(e2.message)
    if ((data as TelegramCheck).state === 'done') return data as TelegramCheck
  }
  return { state: 'waiting', admin_linked: true }
}

export async function adminTelegramUnbindGroup() {
  if (!supabase) return
  const { error } = await supabase.rpc('admin_telegram_unbind_group')
  if (error) throw new Error(error.message)
}

export async function adminGetSetting(key: string): Promise<string> {
  if (!supabase) return readDb().settings[key] ?? ''
  const { data, error } = await supabase.rpc('admin_get_setting', { p_key: key })
  if (error) throw new Error(error.message)
  return (data as string | null) ?? ''
}
