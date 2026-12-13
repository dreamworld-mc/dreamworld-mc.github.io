import { useAuth } from '../../lib/auth'
import { formatDate } from '../../lib/format'
import { LinkCode } from '../../components/LinkCode'

const ROLE_LABEL = { player: 'Игрок', moderator: 'Модератор', admin: 'Администратор' }

export function Profile() {
  const { profile, signOut } = useAuth()
  if (!profile) return <div className="app-page muted">Профиль не найден.</div>

  return (
    <div className="app-page">
      <div className="profile">
        <div className="panel profile__card">
          <img
            className="profile__skin"
            src={`https://mc-heads.net/body/${encodeURIComponent(profile.nickname)}/160`}
            alt={profile.nickname}
          />
          <h1>{profile.nickname}</h1>
          <span className={`tag ${profile.role === 'admin' ? 'tag--red' : profile.role === 'moderator' ? 'tag--light' : 'tag--gray'}`}>
            {ROLE_LABEL[profile.role]}
          </span>
          <p className="muted small">На сайте с {formatDate(profile.created_at)}</p>
          <button className="btn btn--small" onClick={signOut}>
            Выйти
          </button>
        </div>

        <div className="stack">
          <section className="panel">
            <h2>Привязка к серверу</h2>
            {profile.minecraft_uuid ? (
              <div className="alert alert--ok">
                ✅ Аккаунт привязан{profile.linked_at ? ` ${formatDate(profile.linked_at)}` : ''}. Статистика и
                банк будут синхронизироваться с игрой.
              </div>
            ) : (
              <>
                <p className="muted">
                  Подтверди, что это твой ник: получи код и введи его в игре. После этого банк и статистика
                  будут синхронизироваться с сервером.
                </p>
                <LinkCode />
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
