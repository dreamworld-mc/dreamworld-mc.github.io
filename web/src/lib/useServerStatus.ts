import { useEffect, useState } from 'react'

export interface ServerStatus {
  online: boolean
  players: number
  max: number
  names: string[]
  version?: string
}

/**
 * Статус сервера через публичный API mcsrvstat.us.
 * Позже заменим на данные от нашего плагина (точнее и без задержки кэша).
 */
export function useServerStatus(ip: string, refreshMs = 60_000) {
  const [status, setStatus] = useState<ServerStatus | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(ip)}`)
        const json = await res.json()
        if (cancelled) return
        setStatus({
          online: Boolean(json.online),
          players: json.players?.online ?? 0,
          max: json.players?.max ?? 0,
          names: (json.players?.list ?? []).map((p: { name: string }) => p.name),
          version: json.version,
        })
        setError(false)
      } catch {
        if (!cancelled) setError(true)
      }
    }
    load()
    const t = setInterval(load, refreshMs)
    return () => {
      cancelled = true
      clearInterval(t)
    }
  }, [ip, refreshMs])

  return { status, error }
}
