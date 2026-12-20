import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Icon, type IconName } from './Icon'

interface Options {
  title: string
  text?: string
  ok?: string
  cancel?: string
  danger?: boolean
  icon?: IconName
}

/** Своё окно подтверждения вместо системного confirm(): в стиле сайта, на телефоне — снизу. */
export function confirmDialog(opts: Options): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const done = (v: boolean) => {
      resolve(v)
      // даём доиграть анимации закрытия
      setTimeout(() => {
        root.unmount()
        host.remove()
      }, 160)
    }
    root.render(<ConfirmBox {...opts} onDone={done} />)
  })
}

function ConfirmBox({ title, text, ok = 'OK', cancel = 'Отмена', danger, icon, onDone }: Options & { onDone: (v: boolean) => void }) {
  const [closing, setClosing] = useState(false)
  const okRef = useRef<HTMLButtonElement>(null)
  const close = (v: boolean) => {
    if (closing) return
    setClosing(true)
    onDone(v)
  }
  useEffect(() => {
    okRef.current?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false)
    }
    document.addEventListener('keydown', key)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = prev
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={`confirm ${closing ? 'is-closing' : ''}`} onClick={() => close(false)} role="presentation">
      <div
        className={`confirm__box ${danger ? 'confirm__box--danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="confirm__icon">
          <Icon name={icon ?? (danger ? 'trash' : 'shield')} size={22} />
        </span>
        <h2 id="confirm-title">{title}</h2>
        {text && <p>{text}</p>}
        <div className="confirm__actions">
          <button className="btn" onClick={() => close(false)}>
            {cancel}
          </button>
          <button ref={okRef} className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`} onClick={() => close(true)}>
            {ok}
          </button>
        </div>
      </div>
    </div>
  )
}
