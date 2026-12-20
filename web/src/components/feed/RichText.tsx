import type { ReactNode } from 'react'
import type { TextEntity } from '../../lib/feed'

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])|(@[A-Za-z0-9_]{4,32})|(#[\p{L}\d_]+)/gu

/** Обычный текст: ссылки и @упоминания становятся кликабельными */
function linkify(text: string, key = ''): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    if (m.index! > last) out.push(text.slice(last, m.index))
    if (m[3]) {
      out.push(
        <span key={`${key}${m.index}`} className="hashtag">
          {m[3]}
        </span>,
      )
      last = m.index! + m[0].length
      continue
    }
    const href = m[1] ?? `https://t.me/${m[2].slice(1)}`
    out.push(
      <a key={`${key}${m.index}`} href={href} target="_blank" rel="noreferrer">
        {m[0]}
      </a>,
    )
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function wrap(e: TextEntity, text: string, child: ReactNode, key: string): ReactNode {
  switch (e.type) {
    case 'bold':
      return <b key={key}>{child}</b>
    case 'italic':
      return <i key={key}>{child}</i>
    case 'underline':
      return <u key={key}>{child}</u>
    case 'strikethrough':
      return <s key={key}>{child}</s>
    case 'code':
      return <code key={key}>{child}</code>
    case 'pre':
      return <pre key={key}>{child}</pre>
    case 'blockquote':
    case 'expandable_blockquote':
      return <blockquote key={key}>{child}</blockquote>
    case 'spoiler':
      return (
        <span key={key} className="spoiler" onClick={(ev) => ev.currentTarget.classList.add('is-open')}>
          {child}
        </span>
      )
    case 'text_link':
    case 'url':
      return (
        <a key={key} href={e.url ?? text} target="_blank" rel="noreferrer">
          {child}
        </a>
      )
    case 'hashtag':
      return (
        <span key={key} className="hashtag">
          {child}
        </span>
      )
    case 'mention':
      return (
        <a key={key} href={`https://t.me/${text.slice(1)}`} target="_blank" rel="noreferrer">
          {child}
        </a>
      )
    default:
      return child
  }
}

/** Текст поста. Посты из Telegram сохраняют жирный, курсив, ссылки, спойлеры и цитаты. */
export function RichText({ text, entities }: { text: string; entities: TextEntity[] | null }) {
  if (!entities?.length) return <>{linkify(text)}</>
  // режем текст по всем границам форматирования и оборачиваем каждый кусок
  const cuts = new Set([0, text.length])
  for (const e of entities) {
    cuts.add(e.offset)
    cuts.add(Math.min(e.offset + e.length, text.length))
  }
  const points = [...cuts].sort((a, b) => a - b)
  const parts: ReactNode[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]]
    if (a >= b) continue
    const piece = text.slice(a, b)
    const active = entities.filter((e) => e.offset <= a && e.offset + e.length >= b)
    const hasLink = active.some((e) => ['url', 'text_link', 'mention', 'hashtag'].includes(e.type))
    let node: ReactNode = hasLink ? piece : linkify(piece, `${a}-`)
    active.forEach((e, j) => {
      node = wrap(e, text.slice(e.offset, e.offset + e.length), node, `${a}-${j}`)
    })
    parts.push(<span key={a}>{node}</span>)
  }
  return <>{parts}</>
}
