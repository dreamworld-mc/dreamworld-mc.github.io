// Профили игроков: публичная страница, оформление, приватность, уведомления, статистика с сервера.
// Без Supabase (демо-режим) всё хранится в браузере.
import { supabase } from './supabase'
import { demo, uploadAttachments } from './api'
import { listCities } from './cities'
import type { Profile, Role, PlayerStatus } from './types'

export type Visibility = 'all' | 'players' | 'nobody'

export interface Links {
  discord?: string
  telegram?: string
  youtube?: string
  twitch?: string
}

/** Статистика с сервера — её присылает плагин. Расстояния в метрах, урон в сердечках. */
export interface PlayerStats {
  online: boolean
  last_seen: string | null
  first_join: string | null
  playtime_minutes: number
  longest_session_minutes: number
  /** null — игрок скрыл баланс */
  balance: number | null
  advancements: number
  deaths: number
  mob_kills: number
  player_kills: number
  damage_dealt: number
  damage_taken: number
  raids_won: number
  blocks_placed: number
  blocks_mined: number
  diamonds_mined: number
  debris_mined: number
  items_crafted: number
  items_enchanted: number
  walk_m: number
  sprint_m: number
  swim_m: number
  elytra_m: number
  boat_m: number
  ride_m: number
  minecart_m: number
  jumps: number
  fish_caught: number
  animals_bred: number
  villager_trades: number
  times_slept: number
  food_eaten: number
  top_mob: string | null
  top_block: string | null
  updated_at: string
}

export interface CityRef {
  id: string
  name: string
  is_mayor: boolean
}

export interface PublicProfile {
  id: string
  nickname: string
  role: Role
  status: PlayerStatus
  bio: string | null
  status_text: string | null
  city: CityRef | null
  cover: string | null
  accent: string | null
  badges: string[]
  created_at: string
  joined_at: string | null
  linked: boolean
  is_me: boolean
  /** null — игрок скрыл ссылки от тебя */
  links: Links | null
  /** null — статистики ещё нет (плагин не подключён) или она скрыта */
  stats: PlayerStats | null
  counts: { ads: number; comments: number }
  ads: { id: string; body: string; media: string | null; published_at: string }[]
}

export interface Privacy {
  links: Visibility
  stats: Visibility
  balance: Visibility
  dm: Visibility
}
export interface Notify {
  ads: boolean
  comments: boolean
}
export interface MySettings {
  links: Links
  privacy: Privacy
  notify: Notify
}

export interface CardInput {
  bio: string
  status_text: string
  accent: string | null
  cover: string | null
  links: Links
}

export const DEFAULT_PRIVACY: Privacy = { links: 'all', stats: 'all', balance: 'players', dm: 'players' }
export const DEFAULT_NOTIFY: Notify = { ads: true, comments: true }

/** Цвет профиля: рамки, ник, акценты на странице игрока. Можно выбрать из палитры или свой (#rrggbb). */
export const ACCENTS: { id: string; label: string; color: string }[] = [
  { id: 'yellow', label: 'Жёлтый', color: '#ffd23f' },
  { id: 'amber', label: 'Янтарный', color: '#ffb02e' },
  { id: 'orange', label: 'Оранжевый', color: '#ff8a3d' },
  { id: 'red', label: 'Красный', color: '#ff5a4f' },
  { id: 'crimson', label: 'Малиновый', color: '#ff3d77' },
  { id: 'pink', label: 'Розовый', color: '#ff86c8' },
  { id: 'magenta', label: 'Пурпурный', color: '#e45cff' },
  { id: 'violet', label: 'Фиолетовый', color: '#a98bff' },
  { id: 'indigo', label: 'Индиго', color: '#7a8cff' },
  { id: 'blue', label: 'Синий', color: '#4fa3ff' },
  { id: 'sky', label: 'Небесный', color: '#5fd0ff' },
  { id: 'cyan', label: 'Бирюзовый', color: '#2fe0d0' },
  { id: 'teal', label: 'Морской', color: '#2fc49a' },
  { id: 'green', label: 'Зелёный', color: '#5fd35f' },
  { id: 'lime', label: 'Лаймовый', color: '#b6ef4a' },
  { id: 'gold', label: 'Золотой', color: '#e6c36a' },
  { id: 'brown', label: 'Медный', color: '#d08a5a' },
  { id: 'white', label: 'Белый', color: '#f2f2f2' },
]
export const isHexColor = (v?: string | null) => Boolean(v && /^#[0-9a-f]{6}$/i.test(v))

/** Слишком тёмный цвет на тёмном фоне не читается — подмешиваем белый */
function readable(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  if (lum >= 0.42) return hex
  const k = Math.min(0.7, (0.42 - lum) * 1.6)
  r = Math.round(r + (255 - r) * k)
  g = Math.round(g + (255 - g) * k)
  b = Math.round(b + (255 - b) * k)
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)
}
export const accentColor = (id?: string | null) =>
  isHexColor(id) ? readable(id!.toLowerCase()) : (ACCENTS.find((a) => a.id === id)?.color ?? ACCENTS[0].color)

const asset = (path: string) => `${import.meta.env.BASE_URL}covers/${path}`
/** Готовые обложки. video — живая обложка, image — её первый кадр. */
export const COVERS: { id: string; label: string; image: string; video?: string }[] = [
  { id: 'default', label: 'Ночной DreamWorld', image: asset('default.svg') },
  { id: 'sunset', label: 'Закат', image: asset('sunset.webp') },
  { id: 'lake', label: 'Лесное озеро', image: asset('lake.webp') },
  { id: 'rails', label: 'Зимняя дорога', image: asset('rails.webp') },
  { id: 'snow', label: 'Метель', image: asset('snow.webp'), video: asset('snow.mp4') },
]
export const isVideoCover = (url: string) => /\.(mp4|webm)(\?|#|$)/i.test(url)

/** Во что превращается значение cover: готовая обложка или загруженный файл */
export function resolveCover(cover: string | null): { image: string; video?: string } {
  if (cover && !cover.startsWith('preset:')) return isVideoCover(cover) ? { image: '', video: cover } : { image: cover }
  const id = cover?.slice(7)
  return COVERS.find((c) => c.id === id) ?? COVERS[0]
}

/** Лимиты на свою обложку */
export const COVER_LIMITS = { image: 5, gif: 8, video: 12 } as const
export function checkCoverFile(f: File): string | null {
  const mb = f.size / 1024 / 1024
  if (['video/mp4', 'video/webm'].includes(f.type)) return mb > COVER_LIMITS.video ? `Видео больше ${COVER_LIMITS.video} МБ` : null
  if (f.type === 'image/gif') return mb > COVER_LIMITS.gif ? `GIF больше ${COVER_LIMITS.gif} МБ` : null
  if (['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return mb > COVER_LIMITS.image ? `Картинка больше ${COVER_LIMITS.image} МБ` : null
  return 'Подходят JPG, PNG, WebP, GIF, MP4 и WebM'
}

/** Значки — выдаёт администрация */
export const BADGES: { id: string; label: string; icon: string }[] = [
  { id: 'founder', label: 'Основатель', icon: '👑' },
  { id: 'veteran', label: 'Старожил', icon: '🕰️' },
  { id: 'mayor', label: 'Мэр', icon: '🏛️' },
  { id: 'builder', label: 'Строитель', icon: '🧱' },
  { id: 'redstone', label: 'Редстоунер', icon: '🔴' },
  { id: 'trader', label: 'Торговец', icon: '💰' },
  { id: 'explorer', label: 'Исследователь', icon: '🧭' },
  { id: 'artist', label: 'Художник', icon: '🎨' },
  { id: 'helper', label: 'Помощник', icon: '🤝' },
]

const ERRORS: Record<string, string> = {
  'bad cover': 'Эту обложку нельзя поставить.',
  'bad accent': 'Такой цвет не подходит.',
  'bad telegram': 'Telegram: ник из латиницы, цифр и _ (от 4 символов), например @dreamworld',
  'bad twitch': 'Twitch: только ник канала, например dreamworld',
  'bad youtube': 'YouTube: ссылка на канал или @ник',
  'bad discord': 'Discord: не длиннее 40 символов',
  'last admin': 'Ты единственный администратор — сначала назначь другого.',
  forbidden: 'Нет доступа.',
}
const fail = (e: { message: string }) => {
  const key = Object.keys(ERRORS).find((k) => e.message.includes(k))
  return new Error(key ? ERRORS[key] : e.message)
}

// ---------------- Демо ----------------
const EXTRA_KEY = 'dw-demo-profile-extra'
type DemoExtra = Record<string, Partial<MySettings>>
const readExtra = (): DemoExtra => JSON.parse(localStorage.getItem(EXTRA_KEY) ?? '{}')
const writeExtra = (x: DemoExtra) => localStorage.setItem(EXTRA_KEY, JSON.stringify(x))
const DEMO_STATS: Record<string, Partial<PlayerStats>> = {
  steve: {
    online: true, playtime_minutes: 7340, longest_session_minutes: 412, balance: 1250, advancements: 58, deaths: 41,
    mob_kills: 2210, player_kills: 3, damage_dealt: 18450, damage_taken: 9120, raids_won: 2, blocks_placed: 48210,
    blocks_mined: 91233, diamonds_mined: 214, debris_mined: 19, items_crafted: 15320, items_enchanted: 37,
    walk_m: 182400, sprint_m: 96300, swim_m: 8100, elytra_m: 241000, boat_m: 12500, ride_m: 4300, minecart_m: 2100,
    jumps: 40210, fish_caught: 88, animals_bred: 312, villager_trades: 540, times_slept: 120, food_eaten: 1830,
    top_mob: 'minecraft:zombie', top_block: 'minecraft:deepslate',
  },
  mrgr1zzx: {
    online: false, playtime_minutes: 12890, longest_session_minutes: 655, balance: 5400, advancements: 91, deaths: 12,
    mob_kills: 980, player_kills: 0, damage_dealt: 7400, damage_taken: 3100, raids_won: 0, blocks_placed: 120400,
    blocks_mined: 70110, diamonds_mined: 96, debris_mined: 4, items_crafted: 30210, items_enchanted: 12,
    walk_m: 320100, sprint_m: 40500, swim_m: 2300, elytra_m: 12000, boat_m: 800, ride_m: 0, minecart_m: 15400,
    jumps: 61200, fish_caught: 3, animals_bred: 40, villager_trades: 95, times_slept: 260, food_eaten: 2400,
    top_mob: 'minecraft:skeleton', top_block: 'minecraft:stone_bricks',
  },
}

const EMPTY_STATS: PlayerStats = {
  online: false, last_seen: null, first_join: null, playtime_minutes: 0, longest_session_minutes: 0, balance: 0,
  advancements: 0, deaths: 0, mob_kills: 0, player_kills: 0, damage_dealt: 0, damage_taken: 0, raids_won: 0,
  blocks_placed: 0, blocks_mined: 0, diamonds_mined: 0, debris_mined: 0, items_crafted: 0, items_enchanted: 0,
  walk_m: 0, sprint_m: 0, swim_m: 0, elytra_m: 0, boat_m: 0, ride_m: 0, minecart_m: 0, jumps: 0, fish_caught: 0,
  animals_bred: 0, villager_trades: 0, times_slept: 0, food_eaten: 0, top_mob: null, top_block: null,
  updated_at: new Date(0).toISOString(),
}

function canSee(level: Visibility, self: boolean, me: Profile | null) {
  return self || me?.role === 'admin' || me?.role === 'moderator' || level === 'all' || (level === 'players' && me?.status === 'approved')
}

// ---------------- API ----------------

export async function getPlayerProfile(nick: string, me: Profile | null): Promise<PublicProfile | null> {
  if (!supabase) {
    const cities = await listCities(me) // заодно создаёт демо-города
    const p = demo.findProfile(nick)
    if (!p) return null
    const self = me?.id === p.id
    if ((p.status === 'pending' || p.status === 'rejected') && !self && me?.role !== 'admin' && me?.role !== 'moderator') return null
    const x = readExtra()[p.id] ?? {}
    const privacy = { ...DEFAULT_PRIVACY, ...x.privacy }
    const st = DEMO_STATS[p.id]
    const city = p.city_id ? cities.find((c) => c.id === p.city_id && c.status === 'approved') : undefined
    return {
      id: p.id,
      nickname: p.nickname,
      role: p.role,
      status: p.status,
      bio: p.bio ?? null,
      status_text: p.status_text ?? null,
      city: city ? { id: city.id, name: city.name, is_mayor: city.mayor === p.nickname } : null,
      cover: p.cover ?? null,
      accent: p.accent ?? null,
      badges: p.badges ?? (p.id === 'mrgr1zzx' ? ['founder', 'builder'] : p.id === 'steve' ? ['helper'] : []),
      created_at: p.created_at,
      joined_at: p.status === 'approved' ? p.created_at : null,
      linked: Boolean(p.minecraft_uuid),
      is_me: self,
      links: canSee(privacy.links, self, me) ? (x.links ?? {}) : null,
      stats:
        st && canSee(privacy.stats, self, me)
          ? {
              ...EMPTY_STATS,
              last_seen: new Date(Date.now() - 3 * 3_600_000).toISOString(),
              first_join: p.created_at,
              updated_at: new Date().toISOString(),
              ...st,
              balance: canSee(privacy.balance, self, me) ? (st.balance ?? 0) : null,
            }
          : null,
      counts: { ads: 0, comments: 0 },
      ads: [],
    }
  }
  const { data, error } = await supabase.rpc('player_profile', { p_nick: nick })
  if (error) throw fail(error)
  return (data as PublicProfile | null) ?? null
}

export async function getMySettings(me: Profile): Promise<MySettings> {
  if (!supabase) {
    const x = readExtra()[me.id] ?? {}
    return { links: x.links ?? {}, privacy: { ...DEFAULT_PRIVACY, ...x.privacy }, notify: { ...DEFAULT_NOTIFY, ...x.notify } }
  }
  const { data } = await supabase.from('profile_private').select('links, privacy, notify').eq('id', me.id).maybeSingle()
  return {
    links: (data?.links as Links) ?? {},
    privacy: { ...DEFAULT_PRIVACY, ...(data?.privacy as Partial<Privacy>) },
    notify: { ...DEFAULT_NOTIFY, ...(data?.notify as Partial<Notify>) },
  }
}

export async function saveProfileCard(me: Profile, v: CardInput) {
  if (!supabase) {
    const clean = (s: string) => s.trim() || null
    demo.updateProfile(me.id, {
      bio: clean(v.bio),
      status_text: clean(v.status_text),
      accent: v.accent,
      cover: v.cover,
    })
    const x = readExtra()
    x[me.id] = { ...x[me.id], links: Object.fromEntries(Object.entries(v.links).filter(([, s]) => s?.trim())) }
    writeExtra(x)
    return
  }
  const { error } = await supabase.rpc('save_profile', { p: v })
  if (error) throw fail(error)
}

export async function saveSettings(me: Profile, privacy: Partial<Privacy>, notify: Partial<Notify>) {
  if (!supabase) {
    const x = readExtra()
    const cur = x[me.id] ?? {}
    x[me.id] = { ...cur, privacy: { ...DEFAULT_PRIVACY, ...cur.privacy, ...privacy }, notify: { ...DEFAULT_NOTIFY, ...cur.notify, ...notify } }
    writeExtra(x)
    return
  }
  const { error } = await supabase.rpc('save_settings', { p_privacy: privacy, p_notify: notify })
  if (error) throw fail(error)
}

/** Своя обложка: загружаем картинку в хранилище и возвращаем ссылку */
export async function uploadCover(me: Profile, file: File) {
  const bad = checkCoverFile(file)
  if (bad) throw new Error(bad)
  // демо: GIF и видео живут до перезагрузки страницы
  if (!supabase && (file.type === 'image/gif' || file.type.startsWith('video/')))
    return URL.createObjectURL(file) + (file.type.startsWith('video/') ? '#.mp4' : '')
  const [url] = await uploadAttachments(me.id, [file])
  if (!url) throw new Error('Не удалось загрузить картинку')
  return url.replace(/#.*$/, '')
}

export async function setBadges(id: string, badges: string[]) {
  if (!supabase) return demo.updateProfile(id, { badges })
  const { error } = await supabase.rpc('admin_set_badges', { p_id: id, p_badges: badges })
  if (error) throw fail(error)
}

export async function signOutEverywhere() {
  if (!supabase) return
  const { error } = await supabase.auth.signOut({ scope: 'global' })
  if (error) throw fail(error)
}

export async function deleteMyAccount() {
  if (!supabase) throw new Error('В демо-режиме аккаунт не удалить')
  const { error } = await supabase.rpc('delete_my_account')
  if (error) throw fail(error)
  await supabase.auth.signOut()
}

// ---------------- Вид сайта (хранится в браузере) ----------------
export interface Prefs {
  text: 's' | 'm' | 'l'
  motion: boolean
  compact: boolean
}
const PREFS_KEY = 'dw-prefs'
export function readPrefs(): Prefs {
  try {
    return { text: 'm', motion: true, compact: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
  } catch {
    return { text: 'm', motion: true, compact: false }
  }
}
export function applyPrefs(p: Prefs = readPrefs()) {
  const el = document.documentElement
  el.dataset.text = p.text
  el.dataset.motion = p.motion ? 'full' : 'reduced'
  el.dataset.compact = p.compact ? '1' : '0'
}
export function savePrefs(p: Prefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  applyPrefs(p)
}

export const playtime = (min: number) => {
  const h = Math.floor(min / 60)
  return h >= 1 ? `${h.toLocaleString('ru-RU')} ч` : `${min} мин`
}
