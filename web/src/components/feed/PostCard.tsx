import { Link } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import {
  REACTIONS,
  deletePost,
  editPost,
  markViewed,
  moderatePost,
  pinPost,
  reactPost,
  type Post,
  type PostReply,
} from '../../lib/feed'
import { isVideoUrl } from '../../lib/api'
import { confirmDialog } from '../Confirm'
import { headUrl } from '../../lib/format'
import type { Profile } from '../../lib/types'
import { Icon } from '../Icon'
import { RichText } from './RichText'
import { Face } from './Face'
import { MediaGrid } from './MediaGrid'
import { Comments } from './Comments'
import { PostEditor } from './PostEditor'
import { clock, compact, pluralize } from './time'

const LONG = 700

export function PostCard({
  post,
  me,
  highlight,
  onChange,
  onReload,
  onOpenPost,
}: {
  post: Post
  me: Profile | null
  highlight?: boolean
  /** пост изменился (реакция, комментарии) — обновить только его */
  onChange: (p: Post | null) => void
  /** изменилось что-то в ленте целиком (закреп, публикация) */
  onReload: () => void
  /** перейти к другому посту ленты (по цитате ответа) */
  onOpenPost?: (id: string) => void
}) {
  const ref = useRef<HTMLElement>(null)
  const staff = me?.role === 'admin' || me?.role === 'moderator'
  const mine = Boolean(me && post.author?.id === me.id)
  const published = post.status === 'published'
  const [expanded, setExpanded] = useState(post.body.length <= LONG)
  const [showComments, setShowComments] = useState(false)
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState(false)
  const [picker, setPicker] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  // просмотр засчитывается, когда пост хотя бы наполовину на экране
  useEffect(() => {
    if (!published || !ref.current) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          markViewed(post.id)
          io.disconnect()
        }
      },
      { threshold: 0.5 },
    )
    io.observe(ref.current)
    return () => io.disconnect()
  }, [post.id, published])

  useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlight])

  // меню и выбор реакции закрываются по клику мимо
  useEffect(() => {
    if (!menu && !picker) return
    const close = () => {
      setMenu(false)
      setPicker(false)
    }
    const t = setTimeout(() => document.addEventListener('click', close), 0)
    return () => {
      clearTimeout(t)
      document.removeEventListener('click', close)
    }
  }, [menu, picker])

  const run = async (fn: () => Promise<void>, reload = true) => {
    setError('')
    try {
      await fn()
      if (reload) onReload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const react = (emoji: string) => {
    if (me?.status !== 'approved') return
    setPicker(false)
    // сразу показываем результат, не дожидаясь сервера
    const counts = new Map(post.reactions.map((r) => [r.emoji, r.count]))
    if (post.my_reaction) counts.set(post.my_reaction, (counts.get(post.my_reaction) ?? 1) - 1)
    const next = post.my_reaction === emoji ? null : emoji
    if (next) counts.set(next, (counts.get(next) ?? 0) + 1)
    onChange({
      ...post,
      my_reaction: next,
      reactions: [...counts].filter(([, c]) => c > 0).map(([e, c]) => ({ emoji: e, count: c })).sort((a, b) => b.count - a.count),
    })
    run(() => reactPost(post.id, emoji), false)
  }

  const link = `${location.origin}${import.meta.env.BASE_URL}news?post=${post.id}`
  const copyLink = () => {
    navigator.clipboard?.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const when = post.published_at ?? post.created_at
  const isNews = post.kind === 'news'
  const name = isNews ? 'DreamWorld' : (post.author?.nickname ?? 'Игрок')

  if (editing && me)
    return (
      <PostEditor
        initial={{ kind: post.kind, body: post.body, keep: post.media }}
        submitLabel={post.status === 'rejected' && !staff ? 'Отправить снова' : 'Сохранить'}
        onCancel={() => setEditing(false)}
        onSubmit={async (v) => {
          await editPost(me, post.id, v.body, v.keep, v.files)
          setEditing(false)
          onReload()
        }}
      />
    )

  const menuBox = (
    <div className="tgpost__menu">
      <button className="tgpost__more" onClick={() => setMenu(!menu)} aria-label="Ещё">
        <Icon name="more" size={16} />
      </button>
      {menu && (
        <div className="dropdown">
          {published && <button onClick={copyLink}>{copied ? 'Скопировано ✓' : 'Скопировать ссылку'}</button>}
          {post.tg_url && (
            <a href={post.tg_url} target="_blank" rel="noreferrer">
              Открыть в Telegram
            </a>
          )}
          {staff && published && (
            <button onClick={() => run(() => pinPost(post.id, !post.pinned))}>{post.pinned ? 'Открепить' : 'Закрепить'}</button>
          )}
          {(staff || (mine && !published)) && <button onClick={() => setEditing(true)}>Изменить</button>}
          {(staff || mine) && (
            <button
              className="is-danger"
              onClick={async () => {
                setMenu(false)
                const ok = await confirmDialog({
                  title: 'Удалить пост?',
                  text: post.source === 'telegram' ? 'Пост пропадёт только с сайта, в Telegram-канале он останется.' : 'Вернуть его не получится.',
                  ok: 'Удалить',
                  danger: true,
                })
                if (ok) run(() => deletePost(post.id))
              }}
            >
              Удалить
            </button>
          )}
        </div>
      )}
    </div>
  )
  const signature = isNews ? (post.source === 'telegram' ? (post.signature ?? null) : (post.author?.nickname ?? null)) : null

  return (
    <article
      ref={ref}
      id={`post-${post.id}`}
      className={`tgpost ${isNews ? 'tgpost--news' : 'tgpost--ad'} ${highlight ? 'is-highlight' : ''} ${
        post.media.length ? 'has-media' : ''
      }`}
    >
      {isNews ? (
        <div className="tgpost__float">
          {post.pinned && (
            <span className="tgpost__pin" title="Закреплено">
              <Icon name="pin" size={12} />
            </span>
          )}
          {menuBox}
        </div>
      ) : (
        <header className="tgpost__head">
          <Link to={`/u/${encodeURIComponent(name)}`} className="tgpost__avatar-link" aria-label={`Профиль ${name}`}>
            <img className="tgpost__avatar" src={headUrl(name, 64)} alt="" width={40} height={40} />
          </Link>
          <div className="tgpost__who">
            <Link to={`/u/${encodeURIComponent(name)}`} className="tgpost__name">
              <b>{name}</b>
            </Link>
            <span className="tgpost__badge">Объявление</span>
          </div>
          {post.pinned && (
            <span className="tgpost__pin" title="Закреплено">
              <Icon name="pin" size={12} />
            </span>
          )}
          {menuBox}
        </header>
      )}

      {post.status === 'pending' && (
        <div className="tgpost__state tgpost__state--wait">
          {mine && !staff ? '⏳ На проверке у модератора. Пока его видишь только ты.' : '⏳ Ждёт проверки'}
        </div>
      )}
      {post.status === 'rejected' && (
        <div className="tgpost__state tgpost__state--bad">
          Не прошло проверку{post.reject_reason ? `: ${post.reject_reason}` : '.'} Можно исправить и отправить снова.
        </div>
      )}

      {post.reply && <ReplyQuote reply={post.reply} onOpen={onOpenPost} />}

      {post.media.length > 0 && <MediaGrid urls={post.media} />}

      {post.body && (
        <div className={`tgpost__text ${expanded ? '' : 'is-clamped'}`}>
          <RichText text={post.body} entities={post.entities} rich />
        </div>
      )}
      {!expanded && (
        <button className="tgpost__expand" onClick={() => setExpanded(true)}>
          Показать полностью
        </button>
      )}

      {post.status === 'pending' && staff && <Moderate post={post} onDone={onReload} />}

      {published && (
        <div className="tgpost__foot">
          <div className="reactions">
            {post.reactions.map((r) => (
              <button
                key={r.emoji}
                className={`reaction ${post.my_reaction === r.emoji ? 'is-mine' : ''}`}
                onClick={() => react(r.emoji)}
                disabled={me?.status !== 'approved'}
                title={me ? undefined : 'Войди, чтобы ставить реакции'}
              >
                <span className="reaction__emoji">{r.emoji}</span>
                <span className="reaction__count">{r.count}</span>
              </button>
            ))}
            {me?.status === 'approved' && (
              <div className="reactions__add">
                <button className="reaction reaction--add" onClick={() => setPicker(!picker)} aria-label="Поставить реакцию">
                  <Icon name="smile" size={14} />
                </button>
                {picker && (
                  <div className="reactions__picker">
                    {REACTIONS.map((e) => (
                      <button key={e} className={post.my_reaction === e ? 'is-mine' : ''} onClick={() => react(e)}>
                        {e}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="tgpost__meta">
            <span className="tgpost__views" title="Просмотры">
              <Icon name="eye" size={13} />
              {compact(post.views)}
            </span>
            <span>
              {signature && `${signature}, `}
              {post.edited_at && 'изменено '}
              <time dateTime={when} title={new Date(when).toLocaleString('ru-RU')}>
                {clock(when)}
              </time>
            </span>
          </div>
        </div>
      )}
      {error && <div className="alert alert--error small">{error}</div>}

      {published && (
        <>
          <button className={`tgpost__comments ${showComments ? 'is-open' : ''}`} onClick={() => setShowComments(!showComments)}>
            {post.commenters?.length ? (
              <span className="tgpost__faces">
                {post.commenters.map((c, i) => (
                  <Face key={i} name={c.name} avatar={c.avatar} tg={c.tg} size={24} />
                ))}
              </span>
            ) : (
              <Icon name="chat" size={16} />
            )}
            <span className="tgpost__ctext">
              {post.comments ? pluralize(post.comments, ['комментарий', 'комментария', 'комментариев']) : 'Прокомментировать'}
            </span>
            <Icon name="right" size={12} className="tgpost__chev" />
          </button>
          {showComments && (
            <Comments
              postId={post.id}
              me={me}
              onCount={(n) => n !== post.comments && onChange({ ...post, comments: n })}
            />
          )}
        </>
      )}
    </article>
  )
}

/** Цитата поста, на который отвечает этот, — как в Telegram */
function ReplyQuote({ reply, onOpen }: { reply: PostReply; onOpen?: (id: string) => void }) {
  const text = reply.body?.replace(/\s+/g, ' ').trim()
  const thumb = reply.media && !isVideoUrl(reply.media) ? reply.media : null
  const label = text || (reply.media ? (isVideoUrl(reply.media) ? 'Видео' : 'Фото') : 'Сообщение недоступно')
  const open = () => {
    if (reply.id) onOpen?.(reply.id)
    else if (reply.url) window.open(reply.url, '_blank', 'noopener')
  }
  return (
    <button className={`tgreply ${reply.id ? '' : 'is-gone'}`} onClick={open} disabled={!reply.id && !reply.url}>
      {thumb && <img className="tgreply__thumb" src={thumb} alt="" loading="lazy" />}
      <span className="tgreply__text">
        <b>DreamWorld · Новости</b>
        <span>{label}</span>
      </span>
    </button>
  )
}

/** Проверка объявления: модератор может поправить текст, опубликовать или отклонить с причиной */
function Moderate({ post, onDone }: { post: Post; onDone: () => void }) {
  const [body, setBody] = useState(post.body)
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = async (approve: boolean) => {
    setBusy(true)
    setError('')
    try {
      await moderatePost(post.id, approve, reason, body !== post.body ? body : undefined)
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="moderate">
      <label className="field">
        <span>Текст объявления — можно поправить перед публикацией</span>
        <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4096} />
      </label>
      {rejecting && (
        <label className="field">
          <span>Причина отказа — её увидит автор</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Что исправить в объявлении — увидит автор" autoFocus />
        </label>
      )}
      {error && <div className="alert alert--error small">{error}</div>}
      <div className="form__row">
        {rejecting ? (
          <>
            <button className="btn btn--small btn--danger" disabled={busy} onClick={() => act(false)}>
              Отклонить
            </button>
            <button className="btn btn--small" disabled={busy} onClick={() => setRejecting(false)}>
              Назад
            </button>
          </>
        ) : (
          <>
            <button className="btn btn--small btn--primary" disabled={busy || !body.trim()} onClick={() => act(true)}>
              Опубликовать
            </button>
            <button className="btn btn--small" disabled={busy} onClick={() => setRejecting(true)}>
              Отклонить…
            </button>
          </>
        )}
      </div>
    </div>
  )
}
