import { useState } from 'react'

// Текст, свёрнутый до нескольких строк, с кнопкой «Читать полностью»
export function Clamp({ text, lines, className = '' }: { text: string; lines: number; className?: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > lines * 70
  return (
    <>
      <p className={`${className} ${long && !open ? 'is-clamped' : ''}`} style={{ WebkitLineClamp: lines }}>
        {text}
      </p>
      {long && (
        <button className="more" onClick={() => setOpen((v) => !v)}>
          {open ? 'Свернуть' : 'Читать полностью'}
        </button>
      )}
    </>
  )
}
