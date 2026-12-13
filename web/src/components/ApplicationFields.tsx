import { useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'

export interface ApplicationDraft {
  plans: string
  about: string
  files: File[]
  /** уже загруженные скриншоты (при повторной отправке) */
  keep: string[]
  agree: boolean
}

export const emptyDraft = (): ApplicationDraft => ({ plans: '', about: '', files: [], keep: [], agree: false })

const MAX_SHOTS = 3
const MAX_SIZE = 5 * 1024 * 1024

/** Проверка перед отправкой: вернёт текст ошибки или пустую строку */
export function validateDraft(d: ApplicationDraft) {
  if (d.plans.trim().length < 10) return 'Расскажи чуть подробнее, откуда узнал о сервере и какие у тебя планы.'
  if (d.about.trim().length < 10) return 'Напиши пару предложений о себе.'
  if (!d.agree) return 'Подтверди, что прочитал Конституцию сервера.'
  return ''
}

// Поля заявки — те же вопросы, что в боте Telegram
export function ApplicationFields({ value, onChange }: { value: ApplicationDraft; onChange: (d: ApplicationDraft) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<ApplicationDraft>) => onChange({ ...value, ...patch })
  const total = value.keep.length + value.files.length

  const previews = useMemo(() => value.files.map((f) => URL.createObjectURL(f)), [value.files])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const ok = [...list].filter((f) => f.type.startsWith('image/') && f.size <= MAX_SIZE)
    set({ files: [...value.files, ...ok].slice(0, MAX_SHOTS - value.keep.length) })
    if (input.current) input.current.value = ''
  }

  return (
    <>
      <label className="field">
        <span>Откуда узнал(-а) о сервере и какие у тебя планы?</span>
        <textarea
          rows={4}
          maxLength={2000}
          value={value.plans}
          onChange={(e) => set({ plans: e.target.value })}
          placeholder="Например: увидел пост в Telegram, хочу построить дом у моря и открыть магазин"
        />
      </label>
      <label className="field">
        <span>Немного о себе: что умеешь и чем будешь полезен(-а)?</span>
        <textarea
          rows={4}
          maxLength={2000}
          value={value.about}
          onChange={(e) => set({ about: e.target.value })}
          placeholder="Чем увлекаешься, как давно играешь, что любишь строить"
        />
      </label>

      <div className="field">
        <span>
          Скриншоты своих построек <em className="muted">— по желанию, до {MAX_SHOTS}</em>
        </span>
        <div className="shots">
          {value.keep.map((src) => (
            <div key={src} className="shots__item">
              <img src={src} alt="" />
              <button type="button" aria-label="Убрать" onClick={() => set({ keep: value.keep.filter((k) => k !== src) })}>
                ×
              </button>
            </div>
          ))}
          {previews.map((src, i) => (
            <div key={src} className="shots__item">
              <img src={src} alt="" />
              <button
                type="button"
                aria-label="Убрать"
                onClick={() => set({ files: value.files.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          ))}
          {total < MAX_SHOTS && (
            <button type="button" className="shots__add" onClick={() => input.current?.click()}>
              <Icon name="download" size={18} />
              <span>Добавить</span>
            </button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(e) => addFiles(e.target.files)}
        />
        <small className="muted">JPG, PNG или WebP, до 5 МБ каждый</small>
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
