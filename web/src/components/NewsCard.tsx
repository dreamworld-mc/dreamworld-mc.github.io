import type { NewsPost, NewsTag } from '../lib/types'
import { formatDate } from '../lib/format'

export const TAGS: Record<NewsTag, { label: string; cls: string }> = {
  important: { label: 'Важное', cls: 'tag--red' },
  update: { label: 'Обновление', cls: 'tag--light' },
  event: { label: 'Ивент', cls: 'tag--gold' },
  misc: { label: 'Разное', cls: 'tag--gray' },
}

export function NewsCard({ post, compact }: { post: NewsPost; compact?: boolean }) {
  const tag = TAGS[post.tag] ?? TAGS.misc
  return (
    <article className={`panel news-card ${post.pinned ? 'is-pinned' : ''}`}>
      <div className="news-card__meta">
        <span className={`tag ${tag.cls}`}>{tag.label}</span>
        {post.pinned && <span className="tag tag--outline">Закреплено</span>}
        <span className="muted small">{formatDate(post.created_at)}</span>
      </div>
      <h3 className="news-card__title">{post.title}</h3>
      <p className={`news-card__body ${compact ? 'is-compact' : ''}`}>{post.body}</p>
      {post.author && !compact && <div className="muted small">— {post.author.nickname}</div>}
    </article>
  )
}
