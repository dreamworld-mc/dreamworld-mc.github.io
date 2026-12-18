import { useAuth } from '../../lib/auth'
import { ServerStatusCard } from '../../components/ServerStatusCard'
import { FeedView } from '../../components/feed/FeedView'

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return 'Доброй ночи'
  if (h < 12) return 'Доброе утро'
  if (h < 18) return 'Добрый день'
  return 'Добрый вечер'
}

export function Feed() {
  const { profile } = useAuth()
  return (
    <div className="app-page app-page--feed">
      <div className="welcome">
        <div>
          <p className="welcome__hi">{greeting()},</p>
          <h1 className="welcome__name display">{profile?.nickname}</h1>
        </div>
        <ServerStatusCard />
      </div>
      <FeedView />
    </div>
  )
}
