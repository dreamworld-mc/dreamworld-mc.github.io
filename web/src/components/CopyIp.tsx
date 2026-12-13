import { useState } from 'react'

export function CopyIp({ ip }: { ip: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(ip)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* буфер обмена недоступен */
    }
  }
  return (
    <button className={`copy-ip ${copied ? 'is-copied' : ''}`} onClick={copy} title="Скопировать адрес">
      <span className="copy-ip__ip">{ip}</span>
      <span className="copy-ip__hint">{copied ? 'Скопировано!' : 'Копировать'}</span>
    </button>
  )
}
