import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { isDemo } from '../../lib/supabase'
import { changePassword } from '../../lib/api'
import { formatDate } from '../../lib/format'
import {
  ACCENTS,
  COVERS,
  COVER_LIMITS,
  isHexColor,
  resolveCover,
  DEFAULT_NOTIFY,
  DEFAULT_PRIVACY,
  deleteMyAccount,
  getMySettings,
  readPrefs,
  saveProfileCard,
  savePrefs,
  saveSettings,
  signOutEverywhere,
  uploadCover,
  type Links,
  type MySettings,
  type Notify,
  type Prefs,
  type Privacy,
  type PublicProfile,
  type Visibility,
} from '../../lib/profile'
import type { Profile as Me } from '../../lib/types'
import { Icon } from '../../components/Icon'
import { LinkCode } from '../../components/LinkCode'
import { NicknameForm } from '../../components/NicknameForm'
import { TelegramConnect } from '../../components/TelegramConnect'
import { confirmDialog } from '../../components/Confirm'
import { PlayerCard } from '../../components/profile/PlayerCard'
import { listCities, type City } from '../../lib/cities'

const TABS = [
  { id: 'card', label: 'Профиль' },
  { id: 'privacy', label: 'Приватность' },
  { id: 'notify', label: 'Уведомления' },
  { id: 'account', label: 'Аккаунт' },
  { id: 'look', label: 'Вид' },
] as const
type Tab = (typeof TABS)[number]['id']

type Msg = { ok: boolean; text: string } | null
const Note = ({ msg }: { msg: Msg }) =>
  msg ? <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div> : null

export function Profile() {
  const { profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'card') as Tab
  const [settings, setSettings] = useState<MySettings | null>(null)

  useEffect(() => {
    if (profile)
      getMySettings(profile)
        .then(setSettings)
        .catch(() =>
          setSettings({
            links: {},
            privacy: DEFAULT_PRIVACY,
            notify: DEFAULT_NOTIFY,
          }),
        )
  }, [profile])

  if (!profile) return <div className="app-page muted">Профиль не найден.</div>

  return (
    <div className="app-page pf">
      <header className="pf-top">
        <div>
          <h1>Настройки</h1>
          <p className="muted small">Как тебя видят другие игроки и как работает сайт</p>
        </div>
        <Link className="btn btn--small" to={`/u/${encodeURIComponent(profile.nickname)}`}>
          <Icon name="user" size={14} /> Мой профиль
        </Link>
      </header>
      <nav className="pf-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'is-active' : ''}
            onClick={() => setParams(t.id === 'card' ? {} : { tab: t.id }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {!settings ? (
        <div className="panel pf-card muted">Загружаем…</div>
      ) : tab === 'card' ? (
        <CardTab me={profile} links={settings.links} onSaved={(links) => setSettings({ ...settings, links })} />
      ) : tab === 'privacy' ? (
        <PrivacyTab
          me={profile}
          value={settings.privacy}
          onSaved={(privacy) => setSettings({ ...settings, privacy })}
        />
      ) : tab === 'notify' ? (
        <NotifyTab me={profile} value={settings.notify} onSaved={(notify) => setSettings({ ...settings, notify })} />
      ) : tab === 'account' ? (
        <AccountTab />
      ) : (
        <LookTab />
      )}
    </div>
  )
}

// ---------------- Профиль ----------------
interface CardState {
  bio: string
  statusText: string
  accent: string
  cover: string
  links: Links
}
const cleanLinks = (links: Links) =>
  Object.fromEntries(
    Object.entries(links)
      .filter(([, v]) => v?.trim())
      .map(([k, v]) => [k, k === 'youtube' ? v!.trim() : v!.trim().replace(/^@/, '')]),
  ) as Links
const sameCard = (a: CardState, b: CardState) =>
  a.bio.trim() === b.bio.trim() &&
  a.statusText.trim() === b.statusText.trim() &&
  a.accent === b.accent &&
  a.cover === b.cover &&
  JSON.stringify(cleanLinks(a.links)) === JSON.stringify(cleanLinks(b.links))

function CardTab({ me, links: savedLinks, onSaved }: { me: Me; links: Links; onSaved: (l: Links) => void }) {
  const { refreshProfile } = useAuth()
  const [cities, setCities] = useState<City[]>([])
  useEffect(() => {
    listCities(me)
      .then(setCities)
      .catch(() => undefined)
  }, [me])
  const initial = useMemo<CardState>(
    () => ({
      bio: me.bio ?? '',
      statusText: me.status_text ?? '',
      accent: me.accent ?? 'yellow',
      cover: me.cover ?? 'preset:default',
      links: savedLinks,
    }),
    [me, savedLinks],
  )
  const [saved, setSaved] = useState(initial)
  const [v, setV] = useState(initial)
  const set = (patch: Partial<CardState>) => setV((cur) => ({ ...cur, ...patch }))
  const dirty = !sameCard(v, saved)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const file = useRef<HTMLInputElement>(null)

  // не даём случайно уйти со страницы с несохранёнными изменениями
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const myCity = cities.find((x) => x.id === me.city_id && x.status === 'approved') ?? null
  const preview: PublicProfile = useMemo(
    () => ({
      id: me.id,
      nickname: me.nickname,
      role: me.role,
      status: me.status,
      bio: v.bio.trim() || null,
      status_text: v.statusText.trim() || null,
      city: myCity ? { id: myCity.id, name: myCity.name, is_mayor: myCity.is_mine } : null,
      cover: v.cover,
      accent: v.accent,
      badges: me.badges ?? [],
      created_at: me.created_at,
      joined_at: null,
      linked: Boolean(me.minecraft_uuid),
      is_me: true,
      links: cleanLinks(v.links),
      stats: null,
      counts: { ads: 0, comments: 0 },
      ads: [],
    }),
    [me, v, myCity],
  )

  const pick = async (f: File | undefined) => {
    if (!f) return
    setUploading(true)
    setMsg(null)
    try {
      set({ cover: await uploadCover(me, f) })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setUploading(false)
      if (file.current) file.current.value = ''
    }
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const links = cleanLinks(v.links)
      await saveProfileCard(me, { bio: v.bio, status_text: v.statusText, accent: v.accent, cover: v.cover, links })
      await refreshProfile()
      onSaved(links)
      setSaved(v)
      setMsg({ ok: true, text: 'Профиль сохранён' })
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const link = (k: keyof Links) => ({
    value: v.links[k] ?? '',
    onChange: (e: { target: { value: string } }) => set({ links: { ...v.links, [k]: e.target.value } }),
  })
  const custom = !v.cover.startsWith('preset:')
  const customCover = custom ? resolveCover(v.cover) : null
  const customColor = isHexColor(v.accent)

  return (
    <div className="pf-editor">
      <div className="pf-editor__preview">
        <span className="pf-label">Так тебя видят</span>
        <PlayerCard p={preview} preview />
      </div>
      <div className="pf-editor__side">
        <form className="panel pf-card pf-editor__form" onSubmit={save}>
          <h2>Обложка</h2>
          <div className="cover-picker">
            {COVERS.map((c) => {
              const id = `preset:${c.id}`
              return (
                <button
                  type="button"
                  key={c.id}
                  title={c.label}
                  className={`cover-opt${v.cover === id ? ' is-active' : ''}`}
                  onClick={() => set({ cover: id })}
                >
                  <img src={c.image} alt="" />
                  <span>{c.label}</span>
                  {c.video && <i className="cover-opt__live">GIF</i>}
                </button>
              )
            })}
            <button
              type="button"
              className={`cover-opt cover-opt--upload${custom ? ' is-active' : ''}`}
              onClick={() => file.current?.click()}
              disabled={uploading}
              title="Загрузить свою обложку"
            >
              {customCover?.video ? (
                <video src={customCover.video} muted autoPlay loop playsInline />
              ) : customCover ? (
                <img src={customCover.image} alt="" />
              ) : (
                <Icon name="image" size={20} />
              )}
              <span>{uploading ? 'Загружаем…' : 'Своя'}</span>
            </button>
            <input
              ref={file}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              hidden
              onChange={(e) => pick(e.target.files?.[0])}
            />
          </div>
          <small className="muted">
            Своя обложка: JPG, PNG или WebP до {COVER_LIMITS.image} МБ, GIF до {COVER_LIMITS.gif} МБ, MP4 или WebM до{' '}
            {COVER_LIMITS.video} МБ (без звука). Лучше всего смотрится картинка 1200×300.
          </small>

          <h2>Цвет профиля</h2>
          <div className="accent-picker">
            {ACCENTS.map((a) => (
              <button
                type="button"
                key={a.id}
                title={a.label}
                aria-label={a.label}
                className={`accent-opt${v.accent === a.id ? ' is-active' : ''}`}
                style={{ background: a.color }}
                onClick={() => set({ accent: a.id })}
              />
            ))}
            <label
              className={`accent-opt accent-opt--custom${customColor ? ' is-active' : ''}`}
              title="Свой цвет"
              style={customColor ? { background: v.accent } : undefined}
            >
              <input
                type="color"
                value={customColor ? v.accent : '#ffd23f'}
                onChange={(e) => set({ accent: e.target.value.toLowerCase() })}
                aria-label="Свой цвет"
              />
            </label>
          </div>
          <small className="muted">
            {customColor
              ? `Свой цвет ${v.accent}. Слишком тёмные оттенки сайт немного осветлит, чтобы ник читался.`
              : 'Последний квадрат — свой цвет из палитры.'}
          </small>

          <h2>О себе</h2>
          <label className="field">
            <span>Статус — строка под ником</span>
            <input
              value={v.statusText}
              onChange={(e) => set({ statusText: e.target.value })}
              maxLength={80}
              placeholder="До 80 символов"
            />
          </label>
          <label className="field">
            <span>О себе</span>
            <textarea
              rows={3}
              maxLength={500}
              value={v.bio}
              onChange={(e) => set({ bio: e.target.value })}
              placeholder="Чем занимаешься на сервере — до 500 символов"
            />
          </label>

          <h2>Ссылки</h2>
          <div className="pf-two">
            <label className="field">
              <span>Discord</span>
              <input {...link('discord')} maxLength={40} placeholder="Ник в Discord" />
            </label>
            <label className="field">
              <span>Telegram</span>
              <input {...link('telegram')} maxLength={40} placeholder="Ник без @" />
            </label>
            <label className="field">
              <span>YouTube</span>
              <input {...link('youtube')} maxLength={120} placeholder="@канал или ссылка на канал" />
            </label>
            <label className="field">
              <span>Twitch</span>
              <input {...link('twitch')} maxLength={40} placeholder="Ник канала" />
            </label>
          </div>
          <small className="muted">Кто видит ссылки — во вкладке «Приватность».</small>
          {!dirty && <Note msg={msg} />}
        </form>

        <Link className="panel pf-card pf-city" to="/app/cities">
          <Icon name="home" size={20} />
          <div>
            <b>{myCity ? myCity.name : 'Город'}</b>
            <small className="muted">
              {myCity
                ? myCity.is_mine
                  ? 'Ты мэр этого города'
                  : `Ты здесь живёшь · мэр ${myCity.mayor ?? '—'}`
                : 'Выбери город или зарегистрируй свой во вкладке «Города»'}
            </small>
          </div>
          <Icon name="right" size={16} />
        </Link>
      </div>

      {dirty && (
        <div className="savebar" role="status">
          <span>Есть несохранённые изменения</span>
          {msg && !msg.ok && <span className="savebar__err">{msg.text}</span>}
          <button type="button" className="btn btn--small" onClick={() => setV(saved)} disabled={busy}>
            Отменить
          </button>
          <button type="button" className="btn btn--primary btn--small" onClick={() => save()} disabled={busy || uploading}>
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </div>
      )}
    </div>
  )
}

// ---------------- Приватность ----------------
const VIS: { id: Visibility; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'players', label: 'Игроки' },
  { id: 'nobody', label: 'Никто' },
]
const PRIVACY_ROWS: { key: keyof Privacy; title: string; hint: string }[] = [
  { key: 'links', title: 'Ссылки', hint: 'Discord, Telegram, YouTube, Twitch' },
  {
    key: 'stats',
    title: 'Статистика',
    hint: 'Время в игре, блоки, мобы, смерти',
  },
  { key: 'balance', title: 'Баланс', hint: 'Сколько АР на счету в банке' },
]

function PrivacyTab({ me, value, onSaved }: { me: Me; value: Privacy; onSaved: (p: Privacy) => void }) {
  const [msg, setMsg] = useState<Msg>(null)
  const set = async (key: keyof Privacy, v: Visibility) => {
    const next = { ...value, [key]: v }
    setMsg(null)
    try {
      await saveSettings(me, { [key]: v }, {})
      onSaved(next)
      setMsg({ ok: true, text: 'Сохранено' })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }
  return (
    <section className="panel pf-card">
      <h2>Кто что видит</h2>
      <p className="muted small">
        «Игроки» — те, чью заявку одобрили. Администрация видит всё. Ник, скин, роль и «о себе» видны всем.
      </p>
      <div className="pf-rows">
        {PRIVACY_ROWS.map((r) => (
          <div key={r.key} className="pf-row">
            <div>
              <b>{r.title}</b>
              <small className="muted">{r.hint}</small>
            </div>
            <div className="seg seg--small">
              {VIS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={value[r.key] === v.id ? 'is-active' : ''}
                  onClick={() => set(r.key, v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Note msg={msg} />
    </section>
  )
}

// ---------------- Уведомления ----------------
function NotifyTab({ me, value, onSaved }: { me: Me; value: Notify; onSaved: (n: Notify) => void }) {
  const [msg, setMsg] = useState<Msg>(null)
  const toggle = async (key: keyof Notify) => {
    const next = { ...value, [key]: !value[key] }
    setMsg(null)
    try {
      await saveSettings(me, {}, { [key]: next[key] })
      onSaved(next)
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }
  const rows: { key: keyof Notify; title: string; hint: string }[] = [
    {
      key: 'ads',
      title: 'Мои объявления',
      hint: 'Одобрили или отклонили объявление',
    },
    {
      key: 'comments',
      title: 'Комментарии',
      hint: 'Кто-то ответил под моим объявлением',
    },
  ]
  return (
    <div className="pf-stack">
      <section className="panel pf-card">
        <h2>Telegram</h2>
        {isDemo ? <p className="muted small">В демо-режиме Telegram не подключить.</p> : <TelegramConnect />}
      </section>
      <section className="panel pf-card">
        <h2>Что присылать</h2>
        <p className="muted small">Ответ по заявке на сервер приходит всегда.</p>
        <div className="pf-rows">
          {rows.map((r) => (
            <label key={r.key} className="pf-row pf-row--toggle">
              <div>
                <b>{r.title}</b>
                <small className="muted">{r.hint}</small>
              </div>
              <span className={`switch${value[r.key] ? ' is-on' : ''}`}>
                <input type="checkbox" checked={value[r.key]} onChange={() => toggle(r.key)} />
              </span>
            </label>
          ))}
        </div>
        <Note msg={msg} />
      </section>
    </div>
  )
}

// ---------------- Аккаунт ----------------
function AccountTab() {
  const { profile, signOut } = useAuth()
  const [msg, setMsg] = useState<Msg>(null)
  if (!profile) return null

  const everywhere = async () => {
    const ok = await confirmDialog({
      title: 'Выйти на всех устройствах?',
      text: 'Придётся заново войти на телефоне, компьютере и везде, где ты заходил.',
      ok: 'Выйти везде',
      icon: 'logout',
    })
    if (!ok) return
    try {
      await signOutEverywhere()
      await signOut()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }
  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Удалить аккаунт навсегда?',
      text: `Профиль ${profile.nickname}, объявления и комментарии на сайте пропадут. Вернуть их будет нельзя. Игровой прогресс на сервере останется.`,
      ok: 'Удалить',
      danger: true,
      icon: 'trash',
    })
    if (!ok) return
    try {
      await deleteMyAccount()
      location.assign(import.meta.env.BASE_URL)
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }

  return (
    <div className="pf-grid">
      <section className="panel pf-card">
        <h2>Ник</h2>
        <NicknameForm />
      </section>
      <section className="panel pf-card">
        <h2>Привязка к игре</h2>
        {profile.minecraft_uuid ? (
          <div className="alert alert--ok">
            Аккаунт привязан
            {profile.linked_at ? ` ${formatDate(profile.linked_at)}` : ''}. Статистика и банк будут синхронизироваться с
            игрой.
          </div>
        ) : (
          <>
            <p className="muted small">
              Подтверди, что это твой ник: получи код и введи его в игре. После этого банк и статистика будут
              синхронизироваться с сервером.
            </p>
            <LinkCode />
          </>
        )}
      </section>
      {!isDemo && <PasswordForm />}
      <section className="panel pf-card">
        <h2>Вход</h2>
        <p className="muted small">Если заходил с чужого устройства — выйди везде, а потом смени пароль.</p>
        <div className="pf-actions">
          <button className="btn btn--small" onClick={signOut}>
            <Icon name="logout" size={14} /> Выйти
          </button>
          {!isDemo && (
            <button className="btn btn--small" onClick={everywhere}>
              <Icon name="shield" size={14} /> Выйти на всех устройствах
            </button>
          )}
        </div>
      </section>
      <section className="panel pf-card pf-danger">
        <h2>Удаление аккаунта</h2>
        <p className="muted small">Удалит профиль на сайте вместе с объявлениями и комментариями.</p>
        <Note msg={msg} />
        <div className="pf-actions">
          <button className="btn btn--small btn--danger" onClick={remove} disabled={isDemo}>
            <Icon name="trash" size={14} /> Удалить аккаунт
          </button>
        </div>
      </section>
    </div>
  )
}

// ---------------- Вид сайта ----------------
function LookTab() {
  const [p, setP] = useState<Prefs>(readPrefs)
  const set = (patch: Partial<Prefs>) => {
    const next = { ...p, ...patch }
    setP(next)
    savePrefs(next)
  }
  return (
    <section className="panel pf-card">
      <h2>Вид сайта</h2>
      <p className="muted small">Настройки хранятся в этом браузере.</p>
      <div className="pf-rows">
        <div className="pf-row">
          <div>
            <b>Размер текста</b>
            <small className="muted">Для чтения с телефона или большого экрана</small>
          </div>
          <div className="seg seg--small">
            {(
              [
                ['s', 'Мелкий'],
                ['m', 'Обычный'],
                ['l', 'Крупный'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={p.text === id ? 'is-active' : ''}
                onClick={() => set({ text: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="pf-row pf-row--toggle">
          <div>
            <b>Анимации</b>
            <small className="muted">Плавные появления, вращение скина</small>
          </div>
          <span className={`switch${p.motion ? ' is-on' : ''}`}>
            <input type="checkbox" checked={p.motion} onChange={() => set({ motion: !p.motion })} />
          </span>
        </label>
        <label className="pf-row pf-row--toggle">
          <div>
            <b>Компактная лента</b>
            <small className="muted">Меньше отступов, больше постов на экране</small>
          </div>
          <span className={`switch${p.compact ? ' is-on' : ''}`}>
            <input type="checkbox" checked={p.compact} onChange={() => set({ compact: !p.compact })} />
          </span>
        </label>
      </div>
    </section>
  )
}

function PasswordForm() {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const valid = pw.length >= 8 && pw === pw2

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setMsg(null)
    try {
      await changePassword(pw)
      setPw('')
      setPw2('')
      setMsg({ ok: true, text: 'Пароль изменён' })
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="panel pf-card" onSubmit={submit}>
      <h2>Пароль</h2>
      <label className="field">
        <span>Новый пароль</span>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        <small className="muted">Не короче 8 символов</small>
      </label>
      <label className="field">
        <span>Повтори пароль</span>
        <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
        {pw2 && pw !== pw2 && <small className="field__bad">Пароли не совпадают</small>}
      </label>
      {msg && <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div>}
      <div className="form__row">
        <button className="btn btn--primary btn--small" disabled={busy || !valid}>
          {busy ? 'Сохраняем…' : 'Сменить пароль'}
        </button>
      </div>
    </form>
  )
}
