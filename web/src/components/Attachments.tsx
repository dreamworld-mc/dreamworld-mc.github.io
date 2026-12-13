import { isVideoUrl } from '../lib/api'

/** Скриншоты и видео из заявки: превью, по нажатию — открыть целиком */
export function Attachments({ urls }: { urls: string[] }) {
  if (!urls.length) return null
  return (
    <div className="attachments">
      {urls.map((u) =>
        isVideoUrl(u) ? (
          <video key={u} src={u} controls preload="metadata" playsInline />
        ) : (
          <a key={u} href={u} target="_blank" rel="noreferrer">
            <img src={u} alt="" loading="lazy" />
          </a>
        ),
      )}
    </div>
  )
}
