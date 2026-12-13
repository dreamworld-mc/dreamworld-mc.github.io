import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

// Код для привязки аккаунта сайта к игре: игрок вводит /link КОД на сервере
export function LinkCode() {
  const { profile, refreshProfile } = useAuth()
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null)
  const [error, setError] = useState('')

  // пока игрок не привязан — периодически проверяем, не ввёл ли он код в игре
  useEffect(() => {
    if (!code || profile?.minecraft_uuid) return
    const t = setInterval(refreshProfile, 5000)
    return () => clearInterval(t)
  }, [code, profile?.minecraft_uuid, refreshProfile])

  const getCode = async () => {
    setError('')
    if (!supabase) {
      // демо: просто показываем пример кода
      return setCode({ code: 'DEMO42', expires_at: new Date(Date.now() + 600_000).toISOString() })
    }
    const { data, error } = await supabase.rpc('create_link_code')
    if (error) return setError(error.message)
    setCode(Array.isArray(data) ? data[0] : data)
  }

  return (
    <>
      {code ? (
        <div className="link-code">
          <p>Зайди на сервер и введи в чат:</p>
          <code className="link-code__cmd">/link {code.code}</code>
          <p className="muted small">
            Код действует до {new Date(code.expires_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}.
            Страница обновится сама.
          </p>
        </div>
      ) : (
        <button className="btn btn--primary" onClick={getCode}>
          Получить код привязки
        </button>
      )}
      {error && <div className="alert alert--error">{error}</div>}
    </>
  )
}
