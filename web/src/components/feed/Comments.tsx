import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { addComment, deleteComment, listComments, type PostComment } from '../../lib/feed'
import { isVideoUrl } from '../../lib/api'
import { confirmDialog } from '../Confirm'
import type { Profile } from '../../lib/types'
import { Composer } from '../Thread'
import { timeAgo } from './time'
import { Face } from './Face'
import { RichText } from './RichText'
import { MediaGrid } from './MediaGrid'
import { Icon } from '../Icon'

const ROLE = { admin: 'админ', moderator: 'модератор', player: '' }

export function Comments({ postId, me, onCount }: { postId: string; me: Profile | null; onCount: (n: number) => void }) {
  const [list, setList] = useState<PostComment[] | null>(null)
  const [error, setError] = useState('')
  const staff = me?.role === 'admin' || me?.role === 'moderator'
  const canWrite = me?.status === 'approved'

  const load = useCallback(async () => {
    const l = await listComments(postId, me)
    setList(l)
    onCount(l.length)
  }, [postId, me, onCount])
  useEffect(() => {
    load().catch((e) => setError((e as Error).message))
  }, [load])

  const send = async (text: string) => {
    await addComment(postId, text)
    await load()
  }
  const remove = async (id: string) => {
    if (!(await confirmDialog({ title: 'Удалить комментарий?', ok: 'Удалить', danger: true }))) return
    await deleteComment(id)
    await load()
  }

  return (
    <div className="comments">
      {list === null ? (
        <p className="muted small">Загрузка…</p>
      ) : list.length === 0 ? (
        <p className="muted small comments__empty">Комментариев пока нет{canWrite ? ' — будь первым' : ''}.</p>
      ) : (
        <ul className="comments__list">
          {list.map((c) => (
            <li key={c.id} className="comment">
              <Face
                name={c.tg?.name ?? c.author?.nickname ?? ''}
                avatar={c.tg?.avatar}
                color={c.tg?.color}
                tg={Boolean(c.tg)}
                size={32}
              />
              <div className="comment__bubble">
                <div className="comment__head">
                  {!c.tg && c.author ? (
                    <Link className="comment__name" to={`/u/${encodeURIComponent(c.author.nickname)}`}>
                      <b>{c.author.nickname}</b>
                    </Link>
                  ) : (
                    <b className={c.tg ? `comment__tgname face-text--c${(c.tg.color ?? 0) % 8}` : ''}>
                      {c.tg?.name ?? c.author?.nickname ?? 'Удалённый игрок'}
                    </b>
                  )}
                  {c.author && ROLE[c.author.role] && <span className="comment__role">{ROLE[c.author.role]}</span>}
                  {c.tg && (
                    <span className="comment__src" title="Комментарий из Telegram">
                      TG
                    </span>
                  )}
                  <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString('ru-RU')}>
                    {timeAgo(c.created_at)}
                  </time>
                  {(staff || (c.author && c.author.id === me?.id)) && (
                    <button className="comment__del" onClick={() => remove(c.id)}>
                      удалить
                    </button>
                  )}
                </div>
                {c.reply && (
                  <div className="comment__quote">
                    <b>{c.reply.name ?? 'Сообщение'}</b>
                    <span>{c.reply.body || c.reply.doc || (c.reply.media ? 'Фото' : 'Сообщение')}</span>
                  </div>
                )}
                {c.media && c.media.length > 0 && (
                  <div className="comment__media">
                    <MediaGrid urls={c.media} />
                  </div>
                )}
                {c.doc && (
                  <a className="comment__doc" href={c.doc.url} target="_blank" rel="noreferrer">
                    <span className="comment__docicon">
                      <Icon name={isVideoUrl(c.doc.url) ? 'play' : 'download'} size={16} />
                    </span>
                    <span className="comment__doctext">
                      <b>{c.doc.title}</b>
                      <span>{c.doc.size ? `${c.doc.size} · ` : ''}открыть в Telegram</span>
                    </span>
                  </a>
                )}
                {c.body && (
                  <p>
                    <RichText text={c.body} entities={c.entities} />
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <div className="alert alert--error small">{error}</div>}
      {canWrite ? (
        <Composer placeholder="Написать комментарий…" onSend={send} />
      ) : (
        <p className="muted small comments__login">
          {me ? 'Комментировать могут игроки сервера.' : <><Link to="/login">Войди</Link>, чтобы комментировать.</>}
        </p>
      )}
    </div>
  )
}
