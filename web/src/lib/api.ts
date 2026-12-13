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

const DB_KEY = 'dw-demo-db-v2'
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
    screenshots: [],
    status: 'pending',
    reviewed_at: null,
    player_seen_at: day(ago),
    created_at: day(ago),
    updated_at: day(ago),
  })
  return {
    profiles: [
      p(OWNER_NICK, 'admin', 'approved', 30),
      p('Steve', 'player', 'approved', 20),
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

async function uploadScreens(userId: string, files: File[]) {
  if (!supabase) return Promise.all(files.slice(0, 3).map((f) => fileToSmallDataUrl(f)))
  const urls: string[] = []
  for (const [i, f] of files.slice(0, 3).entries()) {
    const ext = f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${userId}/${Date.now()}-${i}.${ext}`
    const { error } = await supabase.storage.from('screenshots').upload(path, f, { contentType: f.type })
    if (error) throw new Error('Не удалось загрузить скриншот: ' + error.message)
    urls.push(supabase.storage.from('screenshots').getPublicUrl(path).data.publicUrl)
  }
  return urls
}

/** Отправить (или повторно отправить) заявку от вошедшего игрока */
export async function submitApplication(userId: string, input: ApplicationInput) {
  const keep = input.keep ?? []
  const screenshots = [...keep, ...(await uploadScreens(userId, input.files.slice(0, 3 - keep.length)))]
  if (!supabase) {
    const db = readDb()
    const now = new Date().toISOString()
    const prev = db.applications.find((a) => a.profile_id === userId)
    const next: Application = {
      id: prev?.id ?? `app-${userId}`,
      profile_id: userId,
      plans: input.plans,
      about: input.about,
      screenshots,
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
    p_screenshots: screenshots,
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

export async function updatePlayer(id: string, patch: { role?: Role; status?: PlayerStatus }) {
  if (!supabase) {
    const db = readDb()
    db.profiles = db.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p))
    writeDb(db)
    return
  }
  const { error } = await supabase.rpc('admin_update_player', {
    p_id: id,
    p_role: patch.role ?? null,
    p_status: patch.status ?? null,
  })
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
