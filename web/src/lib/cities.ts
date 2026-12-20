// Города: игрок подаёт заявку, администрация одобряет, остальные игроки могут поселиться.
// Позже администрация отметит города на карте Незера (поле station).
import { supabase } from './supabase'
import { demo } from './api'
import type { Profile } from './types'

export interface City {
  id: string
  name: string
  description: string | null
  status: 'pending' | 'approved' | 'rejected'
  reject_reason: string | null
  x: number | null
  z: number | null
  station: string | null
  created_at: string
  mayor: string | null
  is_mine: boolean
  residents: number
  /** ники жителей, мэр первым */
  people: string[]
}

const ERRORS: Record<string, string> = {
  'bad city name': 'Название — от 2 до 32 символов.',
  'city pending': 'Твоя заявка на город уже ждёт проверки.',
  'city taken': 'Город с таким названием уже есть.',
  'bad coords': 'Укажи координаты X и Z целыми числами — их видно в игре на F3.',
  'no city': 'Такого города нет.',
  mayor: 'Ты мэр этого города — уйти из него нельзя. Попроси администрацию передать город другому игроку.',
  forbidden: 'Нет доступа.',
  'not pending': 'Заявку уже проверили.',
}
const fail = (e: { message: string }) => {
  const key = Object.keys(ERRORS).find((k) => e.message.includes(k))
  return new Error(key ? ERRORS[key] : e.message)
}

// ---------------- Демо ----------------
const KEY = 'dw-demo-cities'
interface DemoCity extends Omit<City, 'mayor' | 'is_mine' | 'residents' | 'people'> {
  mayor_id: string | null
}
function readDemo(): DemoCity[] {
  const raw = localStorage.getItem(KEY)
  if (raw) return JSON.parse(raw)
  const seed: DemoCity[] = [
    {
      id: 'c-spawn',
      name: 'Спавн',
      description: 'Столица сервера: рынок, банк и вокзал метро.',
      status: 'approved',
      reject_reason: null,
      x: 0,
      z: 0,
      station: null,
      created_at: new Date(Date.now() - 30 * 864e5).toISOString(),
      mayor_id: 'mrgr1zzx',
    },
    {
      id: 'c-mill',
      name: 'Мельница',
      description: 'Деревня фермеров у реки. Пшеница, тыквы и самый вкусный хлеб.',
      status: 'approved',
      reject_reason: null,
      x: 840,
      z: -1260,
      station: null,
      created_at: new Date(Date.now() - 12 * 864e5).toISOString(),
      mayor_id: 'steve',
    },
    {
      id: 'c-pine',
      name: 'Сосновка',
      description: 'Деревянные дома в хвойном лесу, лесопилка и пасека.',
      status: 'approved',
      reject_reason: null,
      x: -1520,
      z: 930,
      station: null,
      created_at: new Date(Date.now() - 6 * 864e5).toISOString(),
      mayor_id: 'notch_fan',
    },
    {
      id: 'c-port',
      name: 'Ледяная пристань',
      description: 'Порт на краю снежного биома. Отсюда уходят лодки на север.',
      status: 'approved',
      reject_reason: null,
      x: 2380,
      z: -2650,
      station: null,
      created_at: new Date(Date.now() - 3 * 864e5).toISOString(),
      mayor_id: null,
    },
  ]
  localStorage.setItem(KEY, JSON.stringify(seed))
  demo.updateProfile('mrgr1zzx', { city_id: 'c-spawn' })
  demo.updateProfile('steve', { city_id: 'c-mill' })
  demo.updateProfile('notch_fan', { city_id: 'c-pine' })
  return seed
}
const writeDemo = (x: DemoCity[]) => localStorage.setItem(KEY, JSON.stringify(x))
const staff = (me: Profile | null) => me?.role === 'admin' || me?.role === 'moderator'

// ---------------- API ----------------
export async function listCities(me: Profile | null): Promise<City[]> {
  if (!supabase) {
    return readDemo()
      .filter((c) => c.status === 'approved' || c.mayor_id === me?.id || staff(me))
      .map((c) => ({
        ...c,
        mayor: c.mayor_id ? (demo.getProfile(c.mayor_id)?.nickname ?? null) : null,
        is_mine: c.mayor_id === me?.id,
        residents: demo.cityPeople(c.id).length,
        people: demo
          .cityPeople(c.id)
          .sort((a, b) => Number(b.id === c.mayor_id) - Number(a.id === c.mayor_id) || a.nickname.localeCompare(b.nickname))
          .map((p) => p.nickname),
      }))
      .sort((a, b) => Number(a.status === 'approved') - Number(b.status === 'approved') || a.name.localeCompare(b.name))
  }
  const { data, error } = await supabase.rpc('cities_list')
  if (error) throw fail(error)
  return (data as City[]) ?? []
}

export async function registerCity(me: Profile, name: string, description: string, x: number, z: number) {
  if (!supabase) {
    const all = readDemo()
    const n = name.trim().replace(/\s+/g, ' ')
    if (n.length < 2 || n.length > 32) throw fail({ message: 'bad city name' })
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw fail({ message: 'bad coords' })
    if (all.some((c) => c.mayor_id === me.id && c.status === 'pending')) throw fail({ message: 'city pending' })
    if (all.some((c) => c.status !== 'rejected' && c.name.toLowerCase() === n.toLowerCase())) throw fail({ message: 'city taken' })
    all.push({
      id: 'c-' + Date.now(),
      name: n,
      description: description.trim() || null,
      status: 'pending',
      reject_reason: null,
      x,
      z,
      station: null,
      created_at: new Date().toISOString(),
      mayor_id: me.id,
    })
    writeDemo(all)
    return
  }
  const { error } = await supabase.rpc('register_city', { p_name: name, p_description: description, p_x: x, p_z: z })
  if (error) throw fail(error)
}

export async function setMyCity(me: Profile, id: string | null) {
  if (!supabase) {
    const cur = readDemo().find((c) => c.id === me.city_id)
    if (cur && cur.mayor_id === me.id && cur.status === 'approved' && cur.id !== id) throw fail({ message: 'mayor' })
    demo.updateProfile(me.id, { city_id: id })
    return
  }
  const { error } = await supabase.rpc('set_my_city', { p_id: id })
  if (error) throw fail(error)
}

export interface CityPatch {
  name?: string
  description?: string
  x?: number | null
  z?: number | null
  station?: string
  mayor?: string
}
export async function updateCity(id: string, patch: CityPatch) {
  if (!supabase) {
    const all = readDemo()
    const c = all.find((x) => x.id === id)
    if (c) {
      const { mayor, ...rest } = patch
      Object.assign(c, rest)
      if (mayor !== undefined) {
        const p = demo.findProfile(mayor)
        c.mayor_id = p?.id ?? null
        if (p && c.status === 'approved') demo.updateProfile(p.id, { city_id: c.id })
      }
    }
    writeDemo(all)
    return
  }
  const { error } = await supabase.rpc('update_city', { p_id: id, p: patch })
  if (error) throw fail(error)
}

export async function reviewCity(id: string, approve: boolean, reason?: string) {
  if (!supabase) {
    const all = readDemo()
    const c = all.find((x) => x.id === id)
    if (c) {
      c.status = approve ? 'approved' : 'rejected'
      c.reject_reason = approve ? null : reason?.trim() || null
      if (approve && c.mayor_id) demo.updateProfile(c.mayor_id, { city_id: c.id })
    }
    writeDemo(all)
    return
  }
  const { error } = await supabase.rpc('review_city', { p_id: id, p_approve: approve, p_reason: reason ?? null })
  if (error) throw fail(error)
}

export async function deleteCity(id: string) {
  if (!supabase) {
    writeDemo(readDemo().filter((c) => c.id !== id))
    return
  }
  const { error } = await supabase.rpc('delete_city', { p_id: id })
  if (error) throw fail(error)
}
