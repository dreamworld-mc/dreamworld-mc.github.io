import { resolveCover } from '../../lib/profile'

/** Обложка профиля: картинка, GIF или зацикленное видео без звука */
export function Cover({ cover, className = 'pcover' }: { cover: string | null; className?: string }) {
  const c = resolveCover(cover)
  const calm = document.documentElement.dataset.motion === 'reduced'
  return (
    <div className={className} aria-hidden>
      {c.video ? (
        <video
          key={c.video}
          src={c.video}
          poster={c.image || undefined}
          autoPlay={!calm}
          muted
          loop
          playsInline
          preload="metadata"
        />
      ) : (
        <img src={c.image} alt="" loading="lazy" />
      )}
    </div>
  )
}
