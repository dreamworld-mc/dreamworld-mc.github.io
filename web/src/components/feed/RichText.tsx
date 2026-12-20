import type { ReactNode } from 'react'
import type { TextEntity } from '../../lib/feed'

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,:;"')\]!?])|(@[A-Za-z0-9_]{4,32})|(#[\p{L}\d_]+)/gu
const TAGS_ONLY = /^(?:#[\p{L}\d_]+[ \t]*)+$/u
const BULLET = /^[ \t]*([•·▪▫◦●‣∙\-–—])[ \t]+/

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

/** Кусок текста [from, to) с форматированием из Telegram */
function renderRange(text: string, entities: TextEntity[], from: number, to: number): ReactNode[] {
  const own = entities.filter((e) => e.offset < to && e.offset + e.length > from)
  if (!own.length) return linkify(text.slice(from, to), `${from}-`)
  const cuts = new Set([from, to])
  for (const e of own) {
    cuts.add(Math.max(from, e.offset))
    cuts.add(Math.min(to, e.offset + e.length))
  }
  const points = [...cuts].sort((a, b) => a - b)
  const parts: ReactNode[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]]
    if (a >= b) continue
    const piece = text.slice(a, b)
    const active = own.filter((e) => e.offset <= a && e.offset + e.length >= b)
    const hasLink = active.some((e) => ['url', 'text_link', 'mention', 'hashtag'].includes(e.type))
    let node: ReactNode = hasLink ? piece : linkify(piece, `${a}-`)
    active.forEach((e, j) => {
      node = wrap(e, text.slice(e.offset, e.offset + e.length), node, `${a}-${j}`)
    })
    parts.push(<span key={a}>{node}</span>)
  }
  return parts
}

/** Абзацы (разделитель — пустая строка) с их позициями в тексте */
function paragraphs(text: string) {
  const out: { from: number; to: number }[] = []
  let start = 0
  for (const m of text.matchAll(/\n[ \t]*\n\s*/g)) {
    if (m.index! > start) out.push({ from: start, to: m.index! })
    start = m.index! + m[0].length
  }
  if (start < text.length) out.push({ from: start, to: text.length })
  return out
}

/** Абзац построчно: строки с «•» или «-» в начале — пункты списка */
function paragraphBody(text: string, entities: TextEntity[], from: number, to: number) {
  const nodes: ReactNode[] = []
  let at = from
  const lines = text.slice(from, to).split('\n')
  lines.forEach((line, i) => {
    const end = at + line.length
    const bullet = line.match(BULLET)
    if (bullet) {
      nodes.push(
        <span key={`li${at}`} className="rt-li">
          {renderRange(text, entities, at + bullet[0].length, end)}
        </span>,
      )
    } else {
      nodes.push(<span key={`ln${at}`}>{renderRange(text, entities, at, end)}</span>)
      if (i < lines.length - 1 && !BULLET.test(lines[i + 1])) nodes.push('\n')
    }
    at = end + 1
  })
  return nodes
}

/**
 * Текст поста. Посты из Telegram сохраняют жирный, курсив, ссылки, спойлеры и цитаты.
 * С rich: короткая первая строка — заголовок, абзацы с отступами, списки,
 * а хэштеги в самом конце — метками.
 */
export function RichText({
  text,
  entities,
  rich,
}: {
  text: string
  entities: TextEntity[] | null | undefined
  rich?: boolean
}) {
  const ents = entities ?? []
  if (!rich) return <>{renderRange(text, ents, 0, text.length)}</>
  const paras = paragraphs(text)
  return (
    <>
      {paras.map((p, i) => {
        const chunk = text.slice(p.from, p.to)
        if (i === paras.length - 1 && i > 0 && TAGS_ONLY.test(chunk.trim())) {
          return (
            <div key={p.from} className="rt-tags">
              {chunk.match(/#[\p{L}\d_]+/gu)!.map((t, j) => (
                <span key={j} className="rt-tag">
                  {t}
                </span>
              ))}
            </div>
          )
        }
        const title = i === 0 && paras.length > 1 && !chunk.includes('\n') && chunk.length <= 90
        return (
          <div key={p.from} className={title ? 'rt-title' : 'rt-p'}>
            {paragraphBody(text, ents, p.from, p.to)}
          </div>
        )
      })}
    </>
  )
}
