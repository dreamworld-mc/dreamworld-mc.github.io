import { FeedView } from '../components/feed/FeedView'
import { SITE } from '../config'
import { Icon } from '../components/Icon'

// Публичная лента: видна всем, даже без входа
export function News() {
  return (
    <section className="section">
      <div className="container container--feed">
        <header className="news-head">
          <h1 className="display">Новости</h1>
          <a className="news-head__tg" href={SITE.links.telegram} target="_blank" rel="noreferrer">
            <Icon name="telegram" size={16} />
            Канал в Telegram
          </a>
        </header>
        <FeedView />
      </div>
    </section>
  )
}
