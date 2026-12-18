import { useCallback, useEffect, useState } from 'react'
import { isVideoUrl } from '../../lib/api'
import { Icon } from '../Icon'

/** Альбом как в Telegram: одна картинка — во всю ширину, несколько — плиткой */
export function MediaGrid({ urls }: { urls: string[] }) {
  const [open, setOpen] = useState<number | null>(null)
  if (!urls.length) return null
  const n = Math.min(urls.length, 5)
  return (
    <>
      <div className={`mg mg--${n}`}>
        {urls.map((u, i) => (
          <button key={u + i} className="mg__item" onClick={() => setOpen(i)} aria-label="Открыть">
            {isVideoUrl(u) ? (
              <>
                <video src={u} preload="metadata" muted playsInline />
                <span className="mg__play">▶</span>
              </>
            ) : (
              <img src={u} alt="" loading="lazy" />
            )}
          </button>
        ))}
      </div>
      {open !== null && <Lightbox urls={urls} start={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function Lightbox({ urls, start, onClose }: { urls: string[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  const go = useCallback((d: number) => setI((v) => (v + d + urls.length) % urls.length), [urls.length])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    document.addEventListener('keydown', key)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = ''
    }
  }, [go, onClose])

  // свайп на телефоне
  const [x0, setX0] = useState<number | null>(null)
  const u = urls[i]
  return (
    <div
      className="lightbox"
      onClick={onClose}
      onTouchStart={(e) => setX0(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (x0 === null) return
        const dx = e.changedTouches[0].clientX - x0
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
        setX0(null)
      }}
    >
      <div className="lightbox__bar" onClick={(e) => e.stopPropagation()}>
        <span>{urls.length > 1 ? `${i + 1} из ${urls.length}` : ''}</span>
        <button className="lightbox__btn" onClick={onClose} aria-label="Закрыть">
          <Icon name="close" size={18} />
        </button>
      </div>
      <div className="lightbox__stage" onClick={(e) => e.stopPropagation()}>
        {isVideoUrl(u) ? <video key={u} src={u} controls autoPlay playsInline /> : <img key={u} src={u} alt="" />}
      </div>
      {urls.length > 1 && (
        <>
          <button className="lightbox__nav lightbox__nav--l" onClick={(e) => (e.stopPropagation(), go(-1))} aria-label="Назад">
            <Icon name="left" size={20} />
          </button>
          <button className="lightbox__nav lightbox__nav--r" onClick={(e) => (e.stopPropagation(), go(1))} aria-label="Вперёд">
            <Icon name="right" size={20} />
          </button>
        </>
      )}
    </div>
  )
}
