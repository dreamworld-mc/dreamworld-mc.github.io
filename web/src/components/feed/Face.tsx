import { headUrl } from '../../lib/format'

/**
 * Аватарка автора: голова скина у игроков сайта, фото из Telegram
 * или первая буква имени на цветном фоне (как в Telegram у людей без фото).
 */
export function Face({
  name,
  avatar,
  tg,
  color,
  size,
  className = '',
}: {
  name: string
  avatar?: string | null
  tg?: boolean
  color?: number | null
  size: number
  className?: string
}) {
  if (!tg) return <img className={`face ${className}`} src={headUrl(name || 'MHF_Question', size * 2 > 64 ? 64 : 32)} alt="" width={size} height={size} />
  if (avatar)
    return <img className={`face ${className}`} src={avatar} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" />
  const c = color ?? [...name].reduce((s, ch) => s + ch.codePointAt(0)!, 0) % 7
  return (
    <span className={`face face--letter face--c${c % 8} ${className}`} style={{ width: size, height: size, fontSize: size * 0.45 }} aria-hidden>
      {[...name.trim()][0]?.toUpperCase() ?? '?'}
    </span>
  )
}
