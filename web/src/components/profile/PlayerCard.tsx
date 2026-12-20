import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../Icon'
import { formatDate } from '../../lib/format'
import { isVideoUrl } from '../../lib/api'
import { BADGES, accentColor, coverStyle, playtime, setBadges, type PublicProfile } from '../../lib/profile'
import type { Profile } from '../../lib/types'

const SkinViewer = lazy(() => import('./SkinViewer'))

const ROLE = {
  player: { label: 'Игрок', cls: 'tag--gray' },
  moderator: { label: 'Модератор', cls: 'tag--light' },
  admin: { label: 'Администратор', cls: 'tag--red' },
}

const ago = (iso: string | null) => {
  if (!iso) return 'давно'
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 2) return 'только что'
  if (m < 60) return `${m} мин назад`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} ч назад`
  return formatDate(iso)
}

const num = (n: number) => n.toLocaleString('ru-RU')

interface Props {
  p: PublicProfile
  me?: Profile | null
  /** превью в настройках: без статистики и объявлений */
  preview?: boolean
  onChanged?: () => void
}

export function PlayerCard({ p, me, preview, onChanged }: Props) {
  const cover = coverStyle(p.cover)
  const staff = me?.role === 'admin' || me?.role === 'moderator'
  const links = p.links ?? {}
  const hasLinks = Object.values(links).some(Boolean)
  const style = { '--accent': accentColor(p.accent) } as CSSProperties

  return (
    <article className={`pcard${preview ? ' pcard--preview' : ''}`} style={style}>
      <div className={cover.className} style={cover.style} />
      <div className="pcard__body">
        <div className="pcard__skin">
          <Suspense fallback={<div className="skin3d skin3d--loading" />}>
            <SkinViewer nick={p.nickname} size={preview ? 180 : 230} />
          </Suspense>
        </div>
        <div className="pcard__info">
          <div className="pcard__head">
            <h1 className="pcard__nick">{p.nickname}</h1>
            {p.stats?.online && <span className="pcard__online">в игре</span>}
          </div>
          {p.status_text && <p className="pcard__status">«{p.status_text}»</p>}
          <div className="pcard__tags">
            <span className={`tag ${ROLE[p.role].cls}`}>{ROLE[p.role].label}</span>
            {p.city && (
              <span className="tag tag--outline">
                <Icon name="home" size={12} /> {p.city}
              </span>
            )}
            {p.clan && (
              <span className="tag tag--outline">
                <Icon name="shield" size={12} /> {p.clan}
              </span>
            )}
            {p.status === 'banned' && <span className="tag tag--red">Заблокирован</span>}
            {p.status === 'pending' && <span className="tag tag--gold">Заявка на рассмотрении</span>}
          </div>
          {p.badges.length > 0 && (
            <div className="pcard__badges">
              {p.badges.map((b) => {
                const d = BADGES.find((x) => x.id === b)
                return d ? (
                  <span key={b} className="pbadge" title={d.label}>
                    <span aria-hidden>{d.icon}</span> {d.label}
                  </span>
                ) : null
              })}
            </div>
          )}
          <p className={p.bio ? 'pcard__bio' : 'pcard__bio muted'}>{p.bio || 'Пока ничего о себе не рассказал.'}</p>
          {hasLinks && <LinksRow links={links} />}
          <div className="pcard__meta">
            <span>
              <Icon name="user" size={13} /> На сайте с {formatDate(p.created_at)}
            </span>
            {p.linked && (
              <span className="pcard__linked">
                <Icon name="pick" size={13} /> Аккаунт привязан к игре
              </span>
            )}
          </div>
        </div>
      </div>

      {!preview && (
        <>
          <Stats p={p} />
          {p.ads.length > 0 && (
            <section className="pcard__section">
              <h2>Объявления</h2>
              <div className="pads">
                {p.ads.map((a) => (
                  <Link key={a.id} className="pad" to={`/news?post=${a.id}`}>
                    {a.media && !isVideoUrl(a.media) && <img src={a.media.replace(/#.*$/, '')} alt="" loading="lazy" />}
                    <span>{a.body.slice(0, 140) || 'Без текста'}</span>
                    <small className="muted">{formatDate(a.published_at)}</small>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {staff && !p.is_me && <BadgeEditor p={p} onChanged={onChanged} />}
        </>
      )}
    </article>
  )
}

function LinksRow({ links }: { links: NonNullable<PublicProfile['links']> }) {
  const [copied, setCopied] = useState(false)
  const yt = links.youtube
    ? links.youtube.startsWith('http')
      ? links.youtube
      : `https://youtube.com/${links.youtube.startsWith('@') ? links.youtube : '@' + links.youtube}`
    : null
  return (
    <div className="plinks">
      {links.discord && (
        <button
          className="plink"
          onClick={() => {
            navigator.clipboard?.writeText(links.discord!)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          title="Скопировать ник в Discord"
        >
          <Icon name="discord" size={14} /> {copied ? 'Скопировано' : links.discord}
        </button>
      )}
      {links.telegram && (
        <a className="plink" href={`https://t.me/${links.telegram}`} target="_blank" rel="noreferrer">
          <Icon name="telegram" size={14} /> @{links.telegram}
        </a>
      )}
      {yt && (
        <a className="plink" href={yt} target="_blank" rel="noreferrer">
          <Icon name="play" size={14} /> YouTube
        </a>
      )}
      {links.twitch && (
        <a className="plink" href={`https://twitch.tv/${links.twitch}`} target="_blank" rel="noreferrer">
          <Icon name="eye" size={14} /> twitch.tv/{links.twitch}
        </a>
      )}
    </div>
  )
}

function Stats({ p }: { p: PublicProfile }) {
  const s = p.stats
  if (!s)
    return (
      <section className="pcard__section">
        <h2>Статистика</h2>
        <p className="muted small pstats__empty">
          {p.linked
            ? 'Игрок скрыл статистику или она ещё не пришла с сервера.'
            : 'Статистика появится после запуска плагина и привязки аккаунта к игре.'}
        </p>
      </section>
    )
  const items: [string, string][] = [
    ['Наиграно', playtime(s.playtime_minutes)],
    ['Баланс', s.balance === null ? 'скрыт' : `${num(s.balance)} АР`],
    ['Поставлено блоков', num(s.blocks_placed)],
    ['Сломано блоков', num(s.blocks_mined)],
    ['Убито мобов', num(s.mob_kills)],
    ['Смертей', num(s.deaths)],
  ]
  return (
    <section className="pcard__section">
      <h2>
        Статистика
        <small className="muted">{s.online ? 'сейчас в игре' : `был в игре ${ago(s.last_seen)}`}</small>
      </h2>
      <div className="pstats">
        {items.map(([k, v]) => (
          <div key={k} className="pstat">
            <b>{v}</b>
            <span>{k}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

function BadgeEditor({ p, onChanged }: { p: PublicProfile; onChanged?: () => void }) {
  const [list, setList] = useState(p.badges)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const toggle = async (id: string) => {
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    setBusy(true)
    setErr('')
    try {
      await setBadges(p.id, next)
      setList(next)
      onChanged?.()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="pcard__section pcard__staff">
      <h2>
        Значки <small className="muted">видно только администрации</small>
      </h2>
      <div className="chips">
        {BADGES.map((b) => (
          <button key={b.id} className={`chip${list.includes(b.id) ? ' is-active' : ''}`} disabled={busy} onClick={() => toggle(b.id)}>
            {b.icon} {b.label}
          </button>
        ))}
      </div>
      {err && <div className="alert alert--error">{err}</div>}
    </section>
  )
}
