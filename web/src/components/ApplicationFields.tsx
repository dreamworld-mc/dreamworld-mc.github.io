import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'
import { MAX_ATTACHMENTS, MAX_IMAGE_MB, MAX_VIDEO_MB, isVideoUrl } from '../lib/api'

export interface ApplicationDraft {
  plans: string
  about: string
  files: File[]
  /** уже загруженные вложения (при повторной отправке) */
  keep: string[]
  agree: boolean
}

export const emptyDraft = (): ApplicationDraft => ({ plans: '', about: '', files: [], keep: [], agree: false })

export const MIN_TEXT = 10
export const MAX_TEXT = 4000

/** Можно ли отправлять заявку */
export const draftReady = (d: ApplicationDraft) =>
  d.plans.trim().length >= MIN_TEXT && d.about.trim().length >= MIN_TEXT && d.agree

const ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime'

function TextField({ label, value, onChange, placeholder }: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  const n = value.trim().length
  return (
    <label className="field">
      <span>{label}</span>
      <textarea rows={4} maxLength={MAX_TEXT} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      <small className="field__count">{n > MAX_TEXT * 0.8 ? `${value.length} / ${MAX_TEXT}` : ''}</small>
    </label>
  )
}

// Поля заявки — те же вопросы, что в боте Telegram
export function ApplicationFields({ value, onChange }: { value: ApplicationDraft; onChange: (d: ApplicationDraft) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState('')
  const set = (patch: Partial<ApplicationDraft>) => onChange({ ...value, ...patch })
  const total = value.keep.length + value.files.length
  const left = MAX_ATTACHMENTS - total

  const previews = useMemo(
    () => value.files.map((f) => ({ url: URL.createObjectURL(f), video: f.type.startsWith('video/') })),
    [value.files],
  )
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews])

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
      const limit = (video ? MAX_VIDEO_MB : MAX_IMAGE_MB) * 1024 * 1024
      if (f.size > limit) {
        problems.push(`«${f.name}» больше ${video ? MAX_VIDEO_MB : MAX_IMAGE_MB} МБ`)
        continue
      }
      ok.push(f)
    }
    if (ok.length > left)
      problems.push(`можно прикрепить не больше ${MAX_ATTACHMENTS} файлов, лишние (${ok.length - left}) не добавлены`)
    set({ files: [...value.files, ...ok.slice(0, left)] })
    setNotice(problems.length ? problems.join('. ').replace(/^./, (c) => c.toUpperCase()) + '.' : '')
    if (input.current) input.current.value = ''
  }

  const removeTile = (i: number, kept: boolean) => {
    setNotice('')
    if (kept) set({ keep: value.keep.filter((_, j) => j !== i) })
    else set({ files: value.files.filter((_, j) => j !== i) })
  }

  const tiles = [
    ...value.keep.map((url, i) => ({ url, video: isVideoUrl(url), kept: true, i })),
    ...previews.map((p, i) => ({ ...p, kept: false, i })),
  ]

  return (
    <>
      <TextField
        label="Откуда узнал(-а) о сервере и какие у тебя планы?"
        value={value.plans}
        onChange={(plans) => set({ plans })}
        placeholder="Где нашёл сервер и чем хочешь заниматься в игре"
      />
      <TextField
        label="Немного о себе: что умеешь и чем будешь полезен(-а)?"
        value={value.about}
        onChange={(about) => set({ about })}
        placeholder="Чем увлекаешься, как давно играешь в Minecraft, что умеешь"
      />

      <div className="field">
        <span>
          Скриншоты и видео <em className="muted">— по желанию</em>
        </span>
        <small className="muted">Постройки, проекты — всё, чем хочешь поделиться.</small>
        <div className="shots">
          {tiles.map((t) => (
            <div key={t.url} className="shots__item">
              {t.video ? <video src={t.url} muted playsInline preload="metadata" /> : <img src={t.url} alt="" />}
              {t.video && <span className="shots__badge">Видео</span>}
              <button type="button" aria-label="Убрать" onClick={() => removeTile(t.i, t.kept)}>
                ×
              </button>
            </div>
          ))}
          {left > 0 && (
            <button type="button" className="shots__add" onClick={() => input.current?.click()}>
              <Icon name="download" size={18} />
              <span>Добавить</span>
            </button>
          )}
        </div>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <small className="muted">
          {total} / {MAX_ATTACHMENTS} · фото до {MAX_IMAGE_MB} МБ, видео до {MAX_VIDEO_MB} МБ
        </small>
        {notice && <small className="field__bad">{notice}</small>}
      </div>

      <label className="checkbox checkbox--top">
        <input type="checkbox" checked={value.agree} onChange={(e) => set({ agree: e.target.checked })} />
        <span>
          Я прочитал(-а) <Link to="/rules" target="_blank">Конституцию сервера</Link> и обязуюсь её соблюдать
        </span>
      </label>
    </>
  )
}
