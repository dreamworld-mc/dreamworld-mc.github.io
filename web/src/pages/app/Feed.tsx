import { useState, type FormEvent } from 'react'
import { useAuth } from '../../lib/auth'
import { supabase, isDemo } from '../../lib/supabase'
import { addDemoNews, useNews } from '../../lib/useNews'
import { formatDate } from '../../lib/format'
import type { NewsPost, NewsTag } from '../../lib/types'
import { ServerStatusCard } from '../../components/ServerStatusCard'
import { Clamp } from '../../components/Clamp'
import dwNews from '../../assets/brand/dw-news.webp'

const TAGS: Record<NewsTag, { label: string; cls: string }> = {
  important: { label: 'Важное', cls: 'tag--red' },
  update: { label: 'Обновление', cls: 'tag--light' },
  event: { label: 'Ивент', cls: 'tag--gold' },
  misc: { label: 'Разное', cls: 'tag--gray' },
}

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return 'Доброй ночи'
  if (h < 12) return 'Доброе утро'
  if (h < 18) return 'Добрый день'
  return 'Добрый вечер'
}

export function Feed() {
  const { profile } = useAuth()
  const { news, loading, reload } = useNews()
  const [filter, setFilter] = useState<NewsTag | 'all'>('all')
  const canPost = profile?.role === 'admin' || profile?.role === 'moderator'

  const shown = filter === 'all' ? news : news.filter((n) => n.tag === filter)
  const [featured, ...rest] = shown

  return (
    <div className="app-page">
      <div className="welcome">
        <div>
          <p className="welcome__hi">{greeting()},</p>
          <h1 className="welcome__name display">{profile?.nickname}</h1>
        </div>
        <ServerStatusCard />
      </div>

      <div className="feed-head">
        <div className="filters">
          <button className={`chip ${filter === 'all' ? 'is-active' : ''}`} onClick={() => setFilter('all')}>
            Все
          </button>
          {(Object.keys(TAGS) as NewsTag[]).map((t) => (
            <button key={t} className={`chip ${filter === t ? 'is-active' : ''}`} onClick={() => setFilter(t)}>
              {TAGS[t].label}
            </button>
          ))}
        </div>
      </div>

      {canPost && <NewsEditor onCreated={reload} />}

      {loading ? (
        <p className="muted">Загрузка…</p>
      ) : !featured ? (
        <div className="panel empty">Новостей пока нет.</div>
      ) : (
        <>
          <FeaturedPost post={featured} />
          <div className="timeline">
            {rest.map((p) => (
              <PostRow key={p.id} post={p} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function Tag({ tag }: { tag: NewsTag }) {
  const t = TAGS[tag] ?? TAGS.misc
  return <span className={`tag ${t.cls}`}>{t.label}</span>
}

function FeaturedPost({ post }: { post: NewsPost }) {
  return (
    <article className={`featured ${post.tag === 'important' ? 'is-important' : ''}`}>
      <img className="featured__badge" src={dwNews} alt="" width={640} height={573} />
      <div className="featured__meta">
        <Tag tag={post.tag} />
        {post.pinned && <span className="tag tag--outline">Закреплено</span>}
        <span className="muted small">{formatDate(post.created_at)}</span>
      </div>
      <h2 className="featured__title">{post.title}</h2>
      <Clamp className="featured__body" text={post.body} lines={4} />
      {post.author && <div className="post-author">— {post.author.nickname}</div>}
    </article>
  )
}

function PostRow({ post }: { post: NewsPost }) {
  const d = new Date(post.created_at)
  return (
    <article className="post reveal">
      <div className="post__date">
        <b className="display">{d.getDate()}</b>
        <span>{d.toLocaleDateString('ru-RU', { month: 'short' }).replace('.', '')}</span>
      </div>
      <div className="post__content">
        <div className="post__meta">
          <Tag tag={post.tag} />
          {post.pinned && <span className="tag tag--outline">Закреплено</span>}
        </div>
        <h3>{post.title}</h3>
        <Clamp className="post__body" text={post.body} lines={2} />
        {post.author && <div className="post-author">— {post.author.nickname}</div>}
      </div>
    </article>
  )
}

function NewsEditor({ onCreated }: { onCreated: () => void }) {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [tag, setTag] = useState<NewsTag>('misc')
  const [pinned, setPinned] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!profile) return
    setError('')
    const post = { title: title.trim(), body: body.trim(), tag, pinned }
    if (isDemo || !supabase) {
      addDemoNews({ ...post, author: { nickname: profile.nickname } })
    } else {
      setBusy(true)
      const { error } = await supabase.from('news').insert({ ...post, author_id: profile.id })
      setBusy(false)
      if (error) return setError(error.message)
    }
    setTitle('')
    setBody('')
    setPinned(false)
    setOpen(false)
    onCreated()
  }

  if (!open)
    return (
      <button className="btn btn--small editor-toggle" onClick={() => setOpen(true)}>
        + Написать новость
      </button>
    )

  return (
    <form className="panel form" onSubmit={submit}>
      <h3>Новая публикация</h3>
      <label className="field">
        <span>Заголовок</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
      </label>
      <label className="field">
        <span>Текст</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} required rows={6} />
      </label>
      <div className="form__row">
        <label className="field">
          <span>Категория</span>
          <select value={tag} onChange={(e) => setTag(e.target.value as NewsTag)}>
            {(Object.keys(TAGS) as NewsTag[]).map((t) => (
              <option key={t} value={t}>
                {TAGS[t].label}
              </option>
            ))}
          </select>
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          Закрепить
        </label>
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      <div className="form__row">
        <button className="btn btn--primary" disabled={busy}>
          Опубликовать
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  )
}
