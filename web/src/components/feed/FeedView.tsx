import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { PAGE, createPost, getPost, loadFeed, postsToReview, type FeedFilter, type Post } from '../../lib/feed'
import { Icon } from '../Icon'
import { PostCard } from './PostCard'
import { PostEditor } from './PostEditor'
import { dayLabel } from './time'
import { SITE } from '../../config'
import { headUrl } from '../../lib/format'
import { isVideoUrl } from '../../lib/api'
import dwNews from '../../assets/brand/dw-news.webp'
import '../../styles/feed.css'

const FILTERS: { id: FeedFilter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'news', label: 'Новости' },
  { id: 'ad', label: 'Объявления' },
]

/** Лента в стиле Telegram-канала: для гостей (/news) и в кабинете (/app) */
export function FeedView() {
  const { profile } = useAuth()
  const me = profile
  const staff = me?.role === 'admin' || me?.role === 'moderator'
  const player = me?.status === 'approved'
  const [params, setParams] = useSearchParams()
  const focus = params.get('post')

  const [filter, setFilter] = useState<FeedFilter>(params.get('review') && player ? 'review' : 'all')
  const [posts, setPosts] = useState<Post[]>([])
  const [pinned, setPinned] = useState<Post | null>(null)
  const [extra, setExtra] = useState<Post | null>(null) // пост по ссылке, которого нет на первой странице
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [toReview, setToReview] = useState(0)
  const [composing, setComposing] = useState(false)
  const [sent, setSent] = useState(false)
  const [jump, setJump] = useState<string | null>(focus)
  const sentinel = useRef<HTMLDivElement>(null)
  const loadingMore = useRef(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const res = await loadFeed(filter, null, me)
      setPosts(res.posts)
      setPinned(res.pinned)
      setHasMore(filter !== 'review' && res.posts.length === PAGE)
      if (staff) setToReview(await postsToReview(me))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [filter, me, staff])
  useEffect(() => {
    load()
  }, [load])

  // ссылка ?post=… — показываем пост, даже если он далеко в ленте
  useEffect(() => {
    if (!focus || loading || posts.some((p) => p.id === focus)) return
    getPost(focus, me).then(setExtra).catch(() => undefined)
  }, [focus, loading, posts, me])

  const loadMore = useCallback(async () => {
    if (loadingMore.current || !posts.length) return
    loadingMore.current = true
    try {
      const last = posts[posts.length - 1]
      const res = await loadFeed(filter, last.published_at, me)
      setPosts((prev) => [...prev, ...res.posts.filter((p) => !prev.some((x) => x.id === p.id))])
      setHasMore(res.posts.length === PAGE)
    } finally {
      loadingMore.current = false
    }
  }, [filter, posts, me])

  // бесконечная прокрутка
  useEffect(() => {
    if (!hasMore || !sentinel.current) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(), { rootMargin: '600px' })
    io.observe(sentinel.current)
    return () => io.disconnect()
  }, [hasMore, loadMore])

  const choose = (f: FeedFilter) => {
    if (f === filter) return
    setLoading(true)
    setFilter(f)
    setSent(false)
    if (params.has('review') || params.has('post')) setParams({}, { replace: true })
  }

  const update = (p: Post | null, id: string) => {
    setPosts((list) => (p ? list.map((x) => (x.id === id ? p : x)) : list.filter((x) => x.id !== id)))
    if (pinned?.id === id) setPinned(p)
    if (extra?.id === id) setExtra(p)
  }

  const goPinned = () => {
    if (!pinned) return
    if (!posts.some((p) => p.id === pinned.id)) setExtra(pinned)
    setJump(null)
    setTimeout(() => setJump(pinned.id), 0)
  }

  const shown = extra && !posts.some((p) => p.id === extra.id) ? [extra, ...posts] : posts

  return (
    <div className="feed">
      <header className="feed__channel">
        <img className="feed__logo" src={dwNews} alt="" width={56} height={56} />
        <div className="feed__title">
          <h1>DreamWorld · Новости</h1>
          <span>Новости сервера и объявления игроков</span>
        </div>
        <a className="feed__tg" href={SITE.links.telegram} target="_blank" rel="noreferrer" title="Канал в Telegram">
          <Icon name="telegram" size={18} />
          <span>Канал</span>
        </a>
      </header>

      {pinned && filter !== 'review' && (
        <button className="pinbar" onClick={goPinned}>
          <span className="pinbar__line" />
          <span className="pinbar__text">
            <b>Закреплённое сообщение</b>
            <span>{pinned.body.split('\n').find((l) => l.trim()) || 'Фото'}</span>
          </span>
          {pinned.media[0] && !isVideoUrl(pinned.media[0]) && <img className="pinbar__thumb" src={pinned.media[0]} alt="" />}
          <Icon name="pin" size={16} />
        </button>
      )}

      <div className="feed__filters filters">
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => choose(f.id)}>
            {f.label}
          </button>
        ))}
        {player && (
          <button className={`chip ${filter === 'review' ? 'is-active' : ''}`} onClick={() => choose('review')}>
            {staff ? 'На проверке' : 'Мои объявления'}
            {staff && toReview > 0 && <span className="chip__count chip__count--hot">{toReview}</span>}
          </button>
        )}
      </div>

      {player && !composing && me && (
        <button className="feed__new" onClick={() => setComposing(true)}>
          <img src={headUrl(me.nickname, 64)} alt="" width={36} height={36} />
          <span>{staff ? `Что нового, ${me.nickname}?` : 'Продаёшь, ищешь людей в город? Размести объявление'}</span>
          <Icon name="image" size={18} />
        </button>
      )}
      {player && composing && me && (
        <PostEditor
          chooseKind={staff}
          submitLabel={staff ? 'Опубликовать' : 'Отправить на проверку'}
          note={staff ? undefined : 'Объявление появится в ленте после проверки модератором. Он может немного поправить текст.'}
          onCancel={() => setComposing(false)}
          onSubmit={async (v) => {
            await createPost(me, v.kind, v.body, v.files)
            setComposing(false)
            if (staff) await load()
            else {
              choose('review')
              setSent(true)
            }
          }}
        />
      )}
      {sent && <div className="alert alert--ok">Объявление отправлено на проверку. Когда его опубликуют, придёт уведомление в Telegram.</div>}

      {!me && (
        <div className="feed__guest">
          <span>Реакции и комментарии доступны игрокам сервера.</span>
          <Link to="/register" className="btn btn--small btn--primary">
            Подать заявку
          </Link>
        </div>
      )}

      {error && <div className="alert alert--error">{error}</div>}

      {loading ? (
        <div className="feed__list">
          {[0, 1].map((i) => (
            <div key={i} className="tgpost tgpost--skeleton" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="empty">
          <Icon name="news" size={28} />
          <p>
            {filter === 'review'
              ? staff
                ? 'Все объявления проверены'
                : 'Здесь появятся твои объявления, пока они на проверке'
              : 'Постов пока нет'}
          </p>
        </div>
      ) : (
        <div className="feed__list">
          {shown.map((p, i) => {
            const day = dayLabel(p.published_at ?? p.created_at)
            const prevDay = i > 0 ? dayLabel(shown[i - 1].published_at ?? shown[i - 1].created_at) : null
            return (
              <Fragment key={p.id}>
                {filter !== 'review' && day !== prevDay && (
                  <div className="feed__day">
                    <span>{day}</span>
                  </div>
                )}
                <PostCard
                  post={p}
                  me={me}
                  highlight={jump === p.id}
                  onChange={(np) => update(np, p.id)}
                  onReload={load}
                />
              </Fragment>
            )
          })}
          {hasMore && <div ref={sentinel} className="feed__more muted small">Загружаю ещё…</div>}
        </div>
      )}
    </div>
  )
}
