import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { addComment, deleteComment, listComments, type PostComment } from '../../lib/feed'
import { headUrl } from '../../lib/format'
import { confirmDialog } from '../Confirm'
import type { Profile } from '../../lib/types'
import { Composer } from '../Thread'
import { timeAgo } from './time'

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
              <img src={headUrl(c.author?.nickname ?? 'MHF_Question', 32)} alt="" width={32} height={32} />
              <div className="comment__bubble">
                <div className="comment__head">
                  <b>{c.author?.nickname ?? 'Удалённый игрок'}</b>
                  {c.author && ROLE[c.author.role] && <span className="comment__role">{ROLE[c.author.role]}</span>}
                  <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString('ru-RU')}>
                    {timeAgo(c.created_at)}
                  </time>
                  {(staff || c.author?.id === me?.id) && (
                    <button className="comment__del" onClick={() => remove(c.id)}>
                      удалить
                    </button>
                  )}
                </div>
                <p>{c.body}</p>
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
