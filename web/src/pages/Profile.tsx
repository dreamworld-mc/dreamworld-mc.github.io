import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { formatDate } from '../lib/format'

const ROLE_LABEL = { player: 'Игрок', moderator: 'Модератор', admin: 'Администратор' }

export function Profile() {
  const { session, profile, loading, signOut, refreshProfile } = useAuth()
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null)
  const [error, setError] = useState('')

  // пока игрок не привязан — периодически проверяем, не ввёл ли он код в игре
  useEffect(() => {
    if (!code || profile?.minecraft_uuid) return
    const t = setInterval(refreshProfile, 5000)
    return () => clearInterval(t)
  }, [code, profile?.minecraft_uuid, refreshProfile])

  if (loading) return <div className="container page muted">Загрузка…</div>
  if (!session) return <Navigate to="/login" replace />
  if (!profile) return <div className="container page muted">Профиль не найден.</div>

  const getCode = async () => {
    if (!supabase) return
    setError('')
    const { data, error } = await supabase.rpc('create_link_code')
    if (error) return setError(error.message)
    setCode(Array.isArray(data) ? data[0] : data)
  }

  return (
    <div className="container page">
      <div className="profile">
        <div className="panel profile__card">
          <img
            className="profile__skin"
            src={`https://mc-heads.net/body/${encodeURIComponent(profile.nickname)}/160`}
            alt={profile.nickname}
          />
          <h1 className="pixel">{profile.nickname}</h1>
          <span className={`tag ${profile.role === 'admin' ? 'tag--red' : profile.role === 'moderator' ? 'tag--blue' : 'tag--gray'}`}>
            {ROLE_LABEL[profile.role]}
          </span>
          <p className="muted small">На сайте с {formatDate(profile.created_at)}</p>
          <button className="btn btn--small" onClick={signOut}>
            Выйти
          </button>
        </div>

        <div className="stack">
          <section className="panel">
            <h2 className="pixel">Привязка к серверу</h2>
            {profile.minecraft_uuid ? (
              <div className="alert alert--ok">
                ✅ Аккаунт привязан{profile.linked_at ? ` ${formatDate(profile.linked_at)}` : ''}. Статистика и
                банк будут синхронизироваться с игрой.
              </div>
            ) : (
              <>
                <p className="muted">
                  Привяжи игровой аккаунт, чтобы подтвердить ник и получить доступ к банку, статистике и
                  другим функциям.
                </p>
                {code ? (
                  <div className="link-code">
                    <p>Зайди на сервер и введи в чат:</p>
                    <code className="link-code__cmd pixel">/link {code.code}</code>
                    <p className="muted small">
                      Код действует до {new Date(code.expires_at).toLocaleTimeString('ru-RU')}. Страница обновится
                      сама.
                    </p>
                  </div>
                ) : (
                  <button className="btn btn--green" onClick={getCode}>
                    Получить код привязки
                  </button>
                )}
                {error && <div className="alert alert--error">{error}</div>}
              </>
            )}
          </section>
          <section className="panel">
            <h2 className="pixel">Скоро в профиле</h2>
            <ul className="checklist">
              <li>Баланс и последние операции</li>
              <li>Игровая статистика: время, смерти, добытые ресурсы</li>
              <li>Достижения и значки</li>
              <li>Статус и описание профиля, друзья</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
