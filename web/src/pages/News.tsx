import { useState, type FormEvent } from 'react'
import { NewsCard, TAGS } from '../components/NewsCard'
import { useNews } from '../lib/useNews'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import type { NewsTag } from '../lib/types'
import dwNews from '../assets/brand/dw-news.webp'

export function News() {
  const { news, loading, reload } = useNews()
  const { profile } = useAuth()
  const [filter, setFilter] = useState<NewsTag | 'all'>('all')
  const canPost = profile?.role === 'admin' || profile?.role === 'moderator'

  const shown = filter === 'all' ? news : news.filter((n) => n.tag === filter)

  return (
    <div className="container page">
      <header className="news-hero">
        <img src={dwNews} alt="DW News" width={640} height={573} />
        <div>
          <h1 className="page-title display">Новости</h1>
          <p className="lead">Обновления, ивенты и важные объявления DreamWorld.</p>
        </div>
      </header>

      {canPost && <NewsEditor onCreated={reload} />}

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

      {loading ? (
        <p className="muted">Загрузка…</p>
      ) : shown.length === 0 ? (
        <div className="panel empty">Новостей пока нет.</div>
      ) : (
        <div className="stack">
          {shown.map((p) => (
            <NewsCard key={p.id} post={p} />
          ))}
        </div>
      )}
    </div>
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
    if (!supabase || !profile) return
    setBusy(true)
    setError('')
    const { error } = await supabase
      .from('news')
      .insert({ title: title.trim(), body: body.trim(), tag, pinned, author_id: profile.id })
    setBusy(false)
    if (error) return setError(error.message)
    setTitle('')
    setBody('')
    setPinned(false)
    setOpen(false)
    onCreated()
  }

  if (!open)
    return (
      <button className="btn btn--green editor-toggle" onClick={() => setOpen(true)}>
        + Написать новость
      </button>
    )

  return (
    <form className="panel form" onSubmit={submit}>
      <h3 className="pixel">Новая публикация</h3>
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
        <button className="btn btn--green" disabled={busy}>
          Опубликовать
        </button>
        <button type="button" className="btn" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  )
}
