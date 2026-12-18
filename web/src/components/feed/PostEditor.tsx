import { useEffect, useMemo, useRef, useState } from 'react'
import { MAX_ATTACHMENTS, MAX_IMAGE_MB, MAX_VIDEO_MB, isVideoUrl } from '../../lib/api'
import { MAX_POST, type PostKind } from '../../lib/feed'
import { Icon } from '../Icon'

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime'

export interface EditorValue {
  kind: PostKind
  body: string
  keep: string[]
  files: File[]
}

/**
 * Редактор поста: текст и до 10 фото/видео.
 * chooseKind — показать выбор «Новость / Объявление» (только модераторам).
 */
export function PostEditor({
  initial,
  chooseKind,
  submitLabel,
  note,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<EditorValue>
  chooseKind?: boolean
  submitLabel: string
  note?: string
  onSubmit: (v: EditorValue) => Promise<void>
  onCancel?: () => void
}) {
  const [v, setV] = useState<EditorValue>({ kind: 'news', body: '', keep: [], files: [], ...initial })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const total = v.keep.length + v.files.length
  const left = MAX_ATTACHMENTS - total
  const ready = (v.body.trim().length > 0 || total > 0) && !busy

  const previews = useMemo(() => v.files.map((f) => ({ url: URL.createObjectURL(f), video: f.type.startsWith('video/') })), [v.files])
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews])

  // поле растёт вместе с текстом
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 480)}px`
  }, [v.body])

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const problems: string[] = []
    const ok: File[] = []
    for (const f of list) {
      const video = f.type.startsWith('video/')
      if (!video && !f.type.startsWith('image/')) {
        problems.push(`«${f.name}» — не фото и не видео`)
        continue
      }
      if (f.size > (video ? MAX_VIDEO_MB : MAX_IMAGE_MB) * 1024 * 1024) {
        problems.push(`«${f.name}» больше ${video ? MAX_VIDEO_MB : MAX_IMAGE_MB} МБ`)
        continue
      }
      ok.push(f)
    }
    if (ok.length > left) problems.push(`в посте не больше ${MAX_ATTACHMENTS} файлов, лишние (${ok.length - left}) не добавлены`)
    setV({ ...v, files: [...v.files, ...ok.slice(0, Math.max(left, 0))] })
    setNotice(problems.length ? problems.join('. ').replace(/^./, (c) => c.toUpperCase()) + '.' : '')
    if (input.current) input.current.value = ''
  }

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await onSubmit(v)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="editor panel">
      {chooseKind && (
        <div className="seg seg--small editor__kind">
          {(['news', 'ad'] as const).map((k) => (
            <button key={k} type="button" className={v.kind === k ? 'is-active' : ''} onClick={() => setV({ ...v, kind: k })}>
              {k === 'news' ? 'Новость' : 'Объявление'}
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={area}
        className="editor__text"
        rows={3}
        maxLength={MAX_POST}
        value={v.body}
        onChange={(e) => setV({ ...v, body: e.target.value })}
        placeholder={v.kind === 'news' ? 'Что нового на сервере?' : 'Продаёшь, покупаешь, ищешь людей в город? Расскажи подробно'}
      />
      {total > 0 && (
        <div className="editor__media">
          {v.keep.map((u, i) => (
            <div key={u} className="editor__tile">
              {isVideoUrl(u) ? <video src={u} muted /> : <img src={u} alt="" />}
              <button type="button" onClick={() => setV({ ...v, keep: v.keep.filter((_, j) => j !== i) })} aria-label="Убрать">
                <Icon name="close" size={10} />
              </button>
            </div>
          ))}
          {previews.map((p, i) => (
            <div key={p.url} className="editor__tile">
              {p.video ? <video src={p.url} muted /> : <img src={p.url} alt="" />}
              <button type="button" onClick={() => setV({ ...v, files: v.files.filter((_, j) => j !== i) })} aria-label="Убрать">
                <Icon name="close" size={10} />
              </button>
            </div>
          ))}
        </div>
      )}
      {notice && <div className="alert alert--warn small">{notice}</div>}
      {error && <div className="alert alert--error small">{error}</div>}
      <div className="editor__bar">
        <button type="button" className="editor__attach" onClick={() => input.current?.click()} disabled={left <= 0}>
          <Icon name="image" size={18} />
          <span>Фото / видео</span>
          {total > 0 && <small>{total} / {MAX_ATTACHMENTS}</small>}
        </button>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <span className="editor__count">{v.body.length > MAX_POST * 0.8 ? `${v.body.length} / ${MAX_POST}` : ''}</span>
        {onCancel && (
          <button type="button" className="btn btn--small" onClick={onCancel} disabled={busy}>
            Отмена
          </button>
        )}
        <button type="button" className="btn btn--small btn--primary" disabled={!ready} onClick={submit}>
          {busy ? 'Публикую…' : submitLabel}
        </button>
      </div>
      {note && <p className="editor__note muted small">{note}</p>}
    </div>
  )
}
