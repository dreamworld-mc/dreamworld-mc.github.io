import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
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

/** Прокрутка, при которой конец ленты (последний пост и поле ввода) стоит внизу экрана, а подвал сайта — ниже */
const feedEnd = () => {
  const el = document.querySelector('.feed')
  if (!el) return 0
  const max = document.documentElement.scrollHeight - window.innerHeight
  // в кабинете на телефоне низ экрана закрывает панель вкладок
  const bar = document.querySelector('.tabbar')
  const inset = bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().height : 0
  return Math.min(max, el.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + inset)
}
// 'instant', а не 'auto': у страницы плавная прокрутка в CSS, и 'auto' перематывал бы всю ленту на глазах
const toBottom = (smooth = false) => window.scrollTo({ top: feedEnd(), behavior: smooth ? 'smooth' : 'instant' })

/**
 * Лента в стиле Telegram-канала: для гостей (/news) и в кабинете (/app).
 * Как в Telegram, новые посты внизу: лента открывается в самом конце,
 * а старые подгружаются, когда листаешь вверх.
 */
export function FeedView() {
  const { profile } = useAuth()
  const me = profile
  const staff = me?.role === 'admin' || me?.role === 'moderator'
  const player = me?.status === 'approved'
  const [params, setParams] = useSearchParams()
  const focus = params.get('post')

  const [filter, setFilter] = useState<FeedFilter>(params.get('review') && player ? 'review' : 'all')
  const [posts, setPosts] = useState<Post[]>([]) // от новых к старым, как отдаёт сервер
  const [pinned, setPinned] = useState<Post | null>(null)
  const [extra, setExtra] = useState<Post | null>(null) // пост по ссылке или цитате, которого ещё нет в ленте
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [toReview, setToReview] = useState(0)
  const [composing, setComposing] = useState(false)
  const [sent, setSent] = useState(false)
  const [jump, setJump] = useState<string | null>(focus)
  const [ready, setReady] = useState(false) // лента уже прокручена вниз — можно грузить старое
  const [farFromEnd, setFarFromEnd] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const loadingMore = useRef(false)
  const wantBottom = useRef(!focus) // после загрузки прокрутить в самый низ
  const stick = useRef(false) // пока грузятся картинки — держимся за низ
  const anchor = useRef<{ id: string; top: number } | null>(null)

  // проверка объявлений — обычный список сверху вниз, остальное — как чат
  const chat = filter !== 'review'

  const load = useCallback(
    async (scrollDown = false) => {
      setError('')
      try {
        const res = await loadFeed(filter, null, me)
        if (scrollDown) wantBottom.current = true
        setPosts(res.posts)
        setPinned(res.pinned)
        setHasMore(filter !== 'review' && res.posts.length === PAGE)
        if (staff) setToReview(await postsToReview(me))
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setLoading(false)
      }
    },
    [filter, me, staff],
  )
  useEffect(() => {
    setReady(false)
    load(!focus)
    // focus нужен только при первом открытии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  // ссылка ?post=… — показываем пост, даже если он далеко в ленте
  useEffect(() => {
    if (!focus || loading || posts.some((p) => p.id === focus)) return
    getPost(focus, me).then(setExtra).catch(() => undefined)
  }, [focus, loading, posts, me])

  // ---------- прокрутка ----------
  useLayoutEffect(() => {
    if (loading) return
    if (wantBottom.current && chat) {
      wantBottom.current = false
      toBottom()
      stick.current = true
      setTimeout(() => (stick.current = false), 3000)
      setReady(true)
      return
    }
    // подгрузили старые посты сверху — экран остаётся на том же посте
    if (anchor.current) {
      const el = document.getElementById(`post-${anchor.current.id}`)
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - anchor.current.top)
      anchor.current = null
    }
    if (!ready) setReady(true)
  }, [posts, loading, chat, ready])

  // картинки догружаются и растягивают ленту: первые секунды держим её прижатой к низу
  useEffect(() => {
    const root = document.querySelector('.feed')
    if (!root) return
    const ro = new ResizeObserver(() => stick.current && toBottom())
    ro.observe(root)
    const release = () => (stick.current = false)
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    window.addEventListener('keydown', release)
    return () => {
      ro.disconnect()
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
      window.removeEventListener('keydown', release)
    }
  }, [loading])

  // кнопка «вниз», если ушёл далеко от свежих постов
  useEffect(() => {
    if (!chat) return
    const onScroll = () => setFarFromEnd(feedEnd() - window.scrollY > 900)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [chat, posts])

  const loadMore = useCallback(async () => {
    if (loadingMore.current || !posts.length) return
    loadingMore.current = true
    try {
      const last = posts[posts.length - 1]
      const res = await loadFeed(filter, last.published_at, me)
      // запоминаем первый видимый пост, чтобы после вставки сверху экран не прыгнул
      if (chat) {
        const cards = list.current?.querySelectorAll<HTMLElement>('.tgpost') ?? []
        for (const c of cards) {
          const r = c.getBoundingClientRect()
          if (r.bottom > 0) {
            anchor.current = { id: c.id.replace('post-', ''), top: r.top }
            break
          }
        }
      }
      setPosts((prev) => [...prev, ...res.posts.filter((p) => !prev.some((x) => x.id === p.id))])
      setHasMore(res.posts.length === PAGE)
    } finally {
      loadingMore.current = false
    }
  }, [filter, posts, me, chat])

  // бесконечная прокрутка: в чате — вверх, в проверке — вниз
  useEffect(() => {
    if (!hasMore || !ready || !top.current) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(), {
      rootMargin: chat ? '700px 0px 0px 0px' : '0px 0px 700px 0px',
    })
    io.observe(top.current)
    return () => io.disconnect()
  }, [hasMore, ready, loadMore, chat])

  const choose = (f: FeedFilter) => {
    if (f === filter) return
    setLoading(true)
    setFilter(f)
    setSent(false)
    setExtra(null)
    if (params.has('review') || params.has('post')) setParams({}, { replace: true })
  }

  const update = (p: Post | null, id: string) => {
    setPosts((list) => (p ? list.map((x) => (x.id === id ? p : x)) : list.filter((x) => x.id !== id)))
    if (pinned?.id === id) setPinned(p)
    if (extra?.id === id) setExtra(p)
  }

  /** перейти к посту: из закрепа или по цитате ответа */
  const openPost = async (id: string, known?: Post | null) => {
    if (!posts.some((p) => p.id === id) && extra?.id !== id) {
      const p = known ?? (await getPost(id, me).catch(() => null))
      if (!p) return
      setExtra(p)
    }
    stick.current = false
    setJump(null)
    setTimeout(() => setJump(id), 0)
  }

  const inList = extra && !posts.some((p) => p.id === extra.id)
  const newestFirst = inList ? (chat ? [...posts, extra] : [extra, ...posts]) : posts
  const shown = chat ? [...newestFirst].reverse() : newestFirst

  const composer = player && me && (
    <>
      {!composing && (
        <button className="feed__new" onClick={() => setComposing(true)}>
          <img src={headUrl(me.nickname, 64)} alt="" width={36} height={36} />
          <span>{staff ? `Что нового, ${me.nickname}?` : 'Продаёшь, ищешь людей в город? Размести объявление'}</span>
          <Icon name="image" size={18} />
        </button>
      )}
      {composing && (
        <PostEditor
          chooseKind={staff}
          submitLabel={staff ? 'Опубликовать' : 'Отправить на проверку'}
          note={staff ? undefined : 'Объявление появится в ленте после проверки модератором. Он может немного поправить текст.'}
          onCancel={() => setComposing(false)}
          onSubmit={async (v) => {
            await createPost(me, v.kind, v.body, v.files)
            setComposing(false)
            if (staff) await load(true)
            else {
              choose('review')
              setSent(true)
            }
          }}
        />
      )}
    </>
  )

  const loader = hasMore && (
    <div ref={top} className="feed__more muted small">
      Загружаю ещё…
    </div>
  )

  return (
    <div className={`feed ${chat ? 'feed--chat' : ''}`}>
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

      {pinned && chat && (
        <button className="pinbar" onClick={() => openPost(pinned.id, pinned)}>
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

      {!chat && composer}
      {sent && <div className="alert alert--ok">Объявление отправлено на проверку. Когда его опубликуют, придёт уведомление в Telegram.</div>}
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
        <div className={`feed__list ${ready ? '' : 'is-placing'}`} ref={list}>
          {chat && (loader || <div className="feed__start muted small">Начало канала</div>)}
          {shown.map((p, i) => {
            const day = dayLabel(p.published_at ?? p.created_at)
            const prevDay = i > 0 ? dayLabel(shown[i - 1].published_at ?? shown[i - 1].created_at) : null
            return (
              <Fragment key={p.id}>
                {chat && day !== prevDay && (
                  <div className="feed__day">
                    <span>{day}</span>
                  </div>
                )}
                <PostCard
                  post={p}
                  me={me}
                  highlight={jump === p.id}
                  onChange={(np) => update(np, p.id)}
                  onReload={() => load()}
                  onOpenPost={openPost}
                />
              </Fragment>
            )
          })}
          {!chat && loader}
        </div>
      )}

      {chat && (
        <div className={`feed__bottom ${composing ? 'is-composing' : ''} ${player ? '' : 'is-static'}`}>
          {farFromEnd && !composing && (
            <button
              className="feed__down"
              onClick={() => toBottom(true)}
              aria-label="К новым постам"
            >
              <Icon name="down" size={18} />
            </button>
          )}
          {composer}
          {!me && (
            <div className="feed__guest">
              <span>Реакции и комментарии доступны игрокам сервера.</span>
              <Link to="/register" className="btn btn--small btn--primary">
                Подать заявку
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
