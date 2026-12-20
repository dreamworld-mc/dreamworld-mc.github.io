import { FeedView } from '../components/feed/FeedView'

// Публичная лента: видна всем, даже без входа
export function News() {
  return (
    <section className="section section--news">
      <div className="container container--feed">
        <FeedView />
      </div>
    </section>
  )
}
