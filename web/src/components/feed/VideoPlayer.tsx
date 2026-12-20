import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../Icon'

export const fmtTime = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${String(sec).padStart(2, '0')}`
}

/** Видеоплеер в стиле сайта: жёлтая пиксельная кнопка, своя полоса перемотки, автоскрытие панели */
export function VideoPlayer({ src, autoPlay }: { src: string; autoPlay?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [muted, setMuted] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [ui, setUi] = useState(true)
  const [seeking, setSeeking] = useState(false)
  const hideTimer = useRef<number>(0)

  // панель прячется через 2.5 с, пока видео играет
  const poke = useCallback(() => {
    setUi(true)
    clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => {
      if (!video.current?.paused) setUi(false)
    }, 2500)
  }, [])
  useEffect(() => () => clearTimeout(hideTimer.current), [])

  const toggle = useCallback(() => {
    const v = video.current
    if (!v) return
    if (v.paused) v.play().catch(() => undefined)
    else v.pause()
    poke()
  }, [poke])

  // пробел — пауза, стрелки вверх/вниз не трогаем (листают альбом стрелки влево/вправо)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'm' || e.key === 'ь') {
        const v = video.current
        if (v) v.muted = !v.muted
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [toggle])

  const seekTo = (clientX: number) => {
    const v = video.current
    const t = track.current
    if (!v || !t || !duration) return
    const r = t.getBoundingClientRect()
    const k = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
    v.currentTime = k * duration
    setTime(k * duration)
  }

  const fullscreen = () => {
    const el = box.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (document.fullscreenElement) document.exitFullscreen()
    else if (el?.requestFullscreen) el.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.())
    else if (el?.webkitRequestFullscreen) el.webkitRequestFullscreen()
    else v?.webkitEnterFullscreen?.() // iPhone умеет только так
  }

  const pct = duration ? (time / duration) * 100 : 0
  const show = ui || !playing || seeking

  return (
    <div
      ref={box}
      className={`vp ${show ? 'is-ui' : ''} ${playing ? 'is-playing' : ''}`}
      onPointerMove={(e) => e.pointerType === 'mouse' && poke()}
    >
      <video
        ref={video}
        src={src}
        autoPlay={autoPlay}
        playsInline
        preload="metadata"
        onClick={() => (ui || !playing ? toggle() : poke())}
        onPlay={() => {
          setPlaying(true)
          poke()
        }}
        onPause={() => {
          setPlaying(false)
          setUi(true)
        }}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => !seeking && setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onProgress={(e) => {
          const v = e.currentTarget
          if (v.buffered.length && v.duration) setBuffered((v.buffered.end(v.buffered.length - 1) / v.duration) * 100)
        }}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
      />

      {waiting && playing && <span className="vp__spin" aria-hidden />}
      {!playing && (
        <button className="vp__big" onClick={toggle} aria-label="Смотреть">
          <Icon name="play" size={30} />
        </button>
      )}

      {/* панель снизу; касания по ней не листают альбом */}
      <div className="vp__bar" onTouchStart={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
        <div
          ref={track}
          className="vp__track"
          role="slider"
          aria-label="Перемотка"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          onKeyDown={(e) => {
            const v = video.current
            if (!v) return
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
            e.stopPropagation()
            v.currentTime += e.key === 'ArrowRight' ? 5 : -5
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setSeeking(true)
            seekTo(e.clientX)
          }}
          onPointerMove={(e) => seeking && seekTo(e.clientX)}
          onPointerUp={() => {
            setSeeking(false)
            poke()
          }}
          onPointerCancel={() => setSeeking(false)}
        >
          <span className="vp__buf" style={{ width: `${buffered}%` }} />
          <span className="vp__fill" style={{ width: `${pct}%` }} />
          <span className="vp__thumb" style={{ left: `${pct}%` }} />
        </div>
        <div className="vp__row">
          <button className="vp__btn" onClick={toggle} aria-label={playing ? 'Пауза' : 'Смотреть'}>
            <Icon name={playing ? 'pause' : 'play'} size={16} />
          </button>
          <span className="vp__time">
            {fmtTime(time)} <i>/ {fmtTime(duration)}</i>
          </span>
          <span className="vp__gap" />
          <button
            className="vp__btn"
            onClick={() => {
              const v = video.current
              if (v) v.muted = !v.muted
              poke()
            }}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <Icon name={muted ? 'mute' : 'sound'} size={16} />
          </button>
          <button className="vp__btn" onClick={fullscreen} aria-label="Во весь экран">
            <Icon name="expand" size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
