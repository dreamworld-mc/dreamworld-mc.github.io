import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { changeNickname } from '../lib/api'
import { NICK_RE, formatDate } from '../lib/format'

const COOLDOWN_DAYS = 30

/** Смена своего ника: свободно до одобрения, потом раз в 30 дней, после привязки к игре — нельзя */
export function NicknameForm() {
  const { profile, refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [nick, setNick] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  if (!profile) return null

  const approved = profile.status === 'approved' && profile.role !== 'admin'
  const nextAt =
    approved && profile.nickname_changed_at
      ? new Date(new Date(profile.nickname_changed_at).getTime() + COOLDOWN_DAYS * 86_400_000)
      : null
  const locked = Boolean(profile.minecraft_uuid) || (nextAt !== null && nextAt > new Date())

  const hint = profile.minecraft_uuid
    ? 'Аккаунт привязан к игре — ник берётся оттуда.'
    : nextAt && nextAt > new Date()
      ? `Следующая смена ника — после ${formatDate(nextAt.toISOString())}`
      : approved
        ? 'Менять ник можно раз в 30 дней. Администрация получит уведомление и обновит белый список.'
        : 'Пока заявка не одобрена, ник можно исправить в любой момент.'

  const valid = NICK_RE.test(nick.trim()) && nick.trim() !== profile.nickname

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setError('')
    try {
      await changeNickname(profile.id, nick.trim())
      await refreshProfile()
      setEditing(false)
      setDone(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return (
      <div className="nick-form">
        <div className="nick-form__row">
          <code className="nick-form__current">{profile.nickname}</code>
          <button
            className="btn btn--small"
            disabled={locked}
            onClick={() => {
              setNick(profile.nickname)
              setDone(false)
              setEditing(true)
            }}
          >
            Изменить
          </button>
        </div>
        {done && <div className="alert alert--ok">Ник изменён. Входи на сайт уже с новым ником.</div>}
        <small className="muted">{hint}</small>
      </div>
    )
  }

  return (
    <form className="nick-form" onSubmit={submit}>
      <label className="field">
        <span>Новый ник — точно как в Minecraft</span>
        <input
          value={nick}
          onChange={(e) => setNick(e.target.value)}
          maxLength={16}
          autoFocus
          autoCapitalize="off"
          spellCheck={false}
        />
        {nick.trim() && !NICK_RE.test(nick.trim()) && (
          <small className="field__bad">От 3 до 16 символов: латиница, цифры и _</small>
        )}
      </label>
      <small className="muted">{hint}</small>
      {error && <div className="alert alert--error">{error}</div>}
      <div className="form__row">
        <button className="btn btn--primary btn--small" disabled={busy || !valid}>
          {busy ? 'Сохраняем…' : 'Сохранить'}
        </button>
        <button type="button" className="btn btn--small" onClick={() => setEditing(false)}>
          Отмена
        </button>
      </div>
    </form>
  )
}
