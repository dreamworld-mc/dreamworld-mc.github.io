import { useState, type FormEvent } from 'react'
import { useAuth } from '../../lib/auth'
import { isDemo } from '../../lib/supabase'
import { changePassword, updateProfile } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { LinkCode } from '../../components/LinkCode'
import { NicknameForm } from '../../components/NicknameForm'
import { TelegramConnect } from '../../components/TelegramConnect'

const ROLE = {
  player: { label: 'Игрок', cls: 'tag--gray' },
  moderator: { label: 'Модератор', cls: 'tag--light' },
  admin: { label: 'Администратор', cls: 'tag--red' },
}

export function Profile() {
  const { profile, signOut } = useAuth()
  if (!profile) return <div className="app-page muted">Профиль не найден.</div>

  return (
    <div className="app-page pf">
      <section className="panel pf-hero">
        <img
          className="pf-hero__skin"
          src={`https://mc-heads.net/body/${encodeURIComponent(profile.nickname)}/180`}
          alt={profile.nickname}
        />
        <div className="pf-hero__info">
          <h1>{profile.nickname}</h1>
          <div className="pf-hero__tags">
            <span className={`tag ${ROLE[profile.role].cls}`}>{ROLE[profile.role].label}</span>
            <span className={`tag ${profile.minecraft_uuid ? 'tag--green' : 'tag--gray'}`}>
              {profile.minecraft_uuid ? 'Привязан к игре' : 'Не привязан к игре'}
            </span>
          </div>
          <p className={profile.bio ? 'pf-hero__bio' : 'pf-hero__bio muted'}>
            {profile.bio || 'Пока ничего о себе не рассказал.'}
          </p>
          <div className="pf-hero__meta">
            <span>
              <Icon name="home" size={14} /> На сайте с {formatDate(profile.created_at)}
            </span>
            {profile.discord && (
              <span>
                <Icon name="discord" size={14} /> {profile.discord}
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="pf-grid">
        <AboutForm />
        <section className="panel pf-card">
          <h2>Ник</h2>
          <NicknameForm />
        </section>
        <section className="panel pf-card">
          <h2>Привязка к игре</h2>
          {profile.minecraft_uuid ? (
            <div className="alert alert--ok">
              Аккаунт привязан{profile.linked_at ? ` ${formatDate(profile.linked_at)}` : ''}. Статистика и банк будут
              синхронизироваться с игрой.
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
        {!isDemo && (
          <section className="panel pf-card">
            <h2>Уведомления</h2>
            <TelegramConnect />
          </section>
        )}
        {!isDemo && <PasswordForm />}
      </div>

      <button className="btn btn--small pf-logout" onClick={signOut}>
        <Icon name="logout" size={14} /> Выйти из аккаунта
      </button>
    </div>
  )
}

function AboutForm() {
  const { profile, refreshProfile } = useAuth()
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [discord, setDiscord] = useState(profile?.discord ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  if (!profile) return null
  const changed = bio.trim() !== (profile.bio ?? '') || discord.trim() !== (profile.discord ?? '')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      await updateProfile(profile.id, bio, discord)
      await refreshProfile()
      setMsg({ ok: true, text: 'Сохранено' })
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="panel pf-card" onSubmit={submit}>
      <h2>О себе</h2>
      <label className="field">
        <span>Пара слов о себе — увидят другие игроки</span>
        <textarea
          rows={3}
          maxLength={500}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Например: строю средневековый город у реки, торгую зельями"
        />
      </label>
      <label className="field">
        <span>Discord</span>
        <input value={discord} onChange={(e) => setDiscord(e.target.value)} maxLength={40} placeholder="Ник в Discord" />
      </label>
      {msg && <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div>}
      <div className="form__row">
        <button className="btn btn--primary btn--small" disabled={busy || !changed}>
          {busy ? 'Сохраняем…' : 'Сохранить'}
        </button>
      </div>
    </form>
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
