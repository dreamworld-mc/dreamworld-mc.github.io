// Профили игроков: публичная страница, оформление, приватность, уведомления, статистика с сервера.
// Без Supabase (демо-режим) всё хранится в браузере.
import { supabase } from './supabase'
import { demo, uploadAttachments } from './api'
import type { CSSProperties } from 'react'
import type { Profile, Role, PlayerStatus } from './types'

export type Visibility = 'all' | 'players' | 'nobody'

export interface Links {
  discord?: string
  telegram?: string
  youtube?: string
  twitch?: string
}

export interface PlayerStats {
  online: boolean
  last_seen: string | null
  playtime_minutes: number
  /** null — игрок скрыл баланс */
  balance: number | null
  deaths: number
  mob_kills: number
  blocks_placed: number
  blocks_mined: number
  updated_at: string
}

export interface PublicProfile {
  id: string
  nickname: string
  role: Role
  status: PlayerStatus
  bio: string | null
  status_text: string | null
  city: string | null
  clan: string | null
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
  city: string
  clan: string
  accent: string | null
  cover: string | null
  links: Links
}

export const DEFAULT_PRIVACY: Privacy = { links: 'all', stats: 'all', balance: 'players', dm: 'players' }
export const DEFAULT_NOTIFY: Notify = { ads: true, comments: true }

/** Цвет профиля: рамки, ник, акценты на странице игрока */
export const ACCENTS: { id: string; label: string; color: string }[] = [
  { id: 'yellow', label: 'Жёлтый', color: '#ffd23f' },
  { id: 'orange', label: 'Оранжевый', color: '#ff9f43' },
  { id: 'red', label: 'Красный', color: '#ff5a4f' },
  { id: 'pink', label: 'Розовый', color: '#ff7fb0' },
  { id: 'violet', label: 'Фиолетовый', color: '#b58cff' },
  { id: 'blue', label: 'Синий', color: '#5ca8ff' },
  { id: 'cyan', label: 'Бирюзовый', color: '#3fe0d0' },
  { id: 'green', label: 'Зелёный', color: '#6fdc6f' },
  { id: 'white', label: 'Белый', color: '#f2f2f2' },
]
export const accentColor = (id?: string | null) => ACCENTS.find((a) => a.id === id)?.color ?? ACCENTS[0].color

/** Готовые обложки — по мотивам миров Minecraft */
export const COVERS: { id: string; label: string }[] = [
  { id: 'overworld', label: 'Верхний мир' },
  { id: 'nether', label: 'Незер' },
  { id: 'end', label: 'Энд' },
  { id: 'ocean', label: 'Океан' },
  { id: 'night', label: 'Ночь' },
  { id: 'gold', label: 'Золото' },
]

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
  steve: { online: true, playtime_minutes: 7340, balance: 1250, deaths: 41, mob_kills: 2210, blocks_placed: 48210, blocks_mined: 91233 },
  mrgr1zzx: { online: false, playtime_minutes: 12890, balance: 5400, deaths: 12, mob_kills: 980, blocks_placed: 120400, blocks_mined: 70110 },
}

function canSee(level: Visibility, self: boolean, me: Profile | null) {
  return self || me?.role === 'admin' || me?.role === 'moderator' || level === 'all' || (level === 'players' && me?.status === 'approved')
}

// ---------------- API ----------------

export async function getPlayerProfile(nick: string, me: Profile | null): Promise<PublicProfile | null> {
  if (!supabase) {
    const p = demo.findProfile(nick)
    if (!p) return null
    const self = me?.id === p.id
    if ((p.status === 'pending' || p.status === 'rejected') && !self && me?.role !== 'admin' && me?.role !== 'moderator') return null
    const x = readExtra()[p.id] ?? {}
    const privacy = { ...DEFAULT_PRIVACY, ...x.privacy }
    const st = DEMO_STATS[p.id]
    return {
      id: p.id,
      nickname: p.nickname,
      role: p.role,
      status: p.status,
      bio: p.bio ?? null,
      status_text: p.status_text ?? null,
      city: p.city ?? (p.id === 'steve' ? 'Мельница' : null),
      clan: p.clan ?? null,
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
              online: false,
              last_seen: new Date(Date.now() - 3 * 3_600_000).toISOString(),
              playtime_minutes: 0,
              deaths: 0,
              mob_kills: 0,
              blocks_placed: 0,
              blocks_mined: 0,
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
      city: clean(v.city),
      clan: clean(v.clan),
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

/** Обложка: готовая (preset:…) или своя картинка */
export function coverStyle(cover: string | null): { className: string; style?: CSSProperties } {
  if (!cover) return { className: 'pcover pcover--overworld' }
  if (cover.startsWith('preset:')) return { className: `pcover pcover--${cover.slice(7)}` }
  return { className: 'pcover pcover--image', style: { backgroundImage: `url("${cover.replace(/"/g, '')}")` } }
}

