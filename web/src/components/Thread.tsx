import { useState, type FormEvent } from 'react'
import type { ApplicationMessage } from '../lib/types'
import { headUrl } from '../lib/format'
import dwLogo from '../assets/brand/dw.webp'

function time(iso: string) {
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/**
 * Переписка по заявке в виде чата.
 * viewer — кто смотрит: свои сообщения справа, чужие слева.
 * unreadAfter — сообщения администрации новее этой даты помечаются как новые.
 */
export function Thread({
  messages,
  viewer,
  nickname,
  unreadAfter,
}: {
  messages: ApplicationMessage[]
  viewer: 'admin' | 'player'
  nickname: string
  unreadAfter?: string
}) {
  return (
    <div className="thread">
      {messages.map((m) => {
        const mine = (viewer === 'admin') === m.from_admin
        const fresh = viewer === 'player' && m.from_admin && unreadAfter && m.created_at > unreadAfter
        return (
          <div key={m.id} className={`msg ${mine ? 'msg--mine' : ''} ${fresh ? 'is-new' : ''}`}>
            {!mine && (
              <img
                className="msg__ava"
                src={m.from_admin ? dwLogo : headUrl(nickname, 64)}
                alt=""
                width={32}
                height={32}
              />
            )}
            <div className="msg__bubble">
              <span className="msg__who">
                {m.from_admin ? 'Администрация' : nickname}
                {fresh && <b className="msg__new">новое</b>}
              </span>
              <p>{m.body}</p>
              <time>{time(m.created_at)}</time>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Поле для сообщения: кнопка неактивна, пока текст пустой */
export function Composer({
  placeholder,
  onSend,
  label = 'Отправить',
}: {
  placeholder: string
  onSend: (text: string) => Promise<void>
  label?: string
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    setError('')
    try {
      await onSend(text)
      setText('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      <textarea
        rows={2}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e)
        }}
      />
      <button className="btn btn--primary btn--small" disabled={busy || !text.trim()}>
        {busy ? '…' : label}
      </button>
      {error && <div className="alert alert--error">{error}</div>}
    </form>
  )
}
