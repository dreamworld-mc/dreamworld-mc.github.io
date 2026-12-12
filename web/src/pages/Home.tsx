import { Link } from 'react-router-dom'
import { SITE } from '../config'
import { CopyIp } from '../components/CopyIp'
import { PixelTerrain } from '../components/PixelTerrain'
import { ServerStatusCard } from '../components/ServerStatusCard'
import { NewsCard } from '../components/NewsCard'
import { useNews } from '../lib/useNews'
import { Moon } from '../components/Moon'
import wordmark from '../assets/brand/dreamworld.webp'

const FEATURES = [
  { to: '/news', icon: '📰', title: 'Новости', text: 'Обновления, ивенты и важные объявления сервера.' },
  { to: '/bank', icon: '💰', title: 'Банк', text: 'Счета, переводы и история операций между игроками.' },
  { to: '/nether', icon: '🔥', title: 'Карта Ада', text: 'Схема дорог в Аду в стиле метро: станции и ветки.' },
  { to: '/messenger', icon: '✉️', title: 'Мессенджер', text: 'Личные сообщения и чаты прямо на сайте.' },
  { to: '/stats', icon: '📊', title: 'Статистика', text: 'Время в игре, достижения и рейтинги игроков.' },
  { to: '/rules', icon: '📜', title: 'Правила', text: 'Что можно и чего нельзя делать на сервере.' },
]

const STEPS = [
  { n: 1, title: 'Запусти Minecraft', text: `Версия ${SITE.version}. Подойдёт лицензия или любой лаунчер.` },
  { n: 2, title: 'Добавь сервер', text: 'Сетевая игра → Добавить → вставь адрес сервера.' },
  { n: 3, title: 'Привяжи аккаунт', text: 'Зарегистрируйся на сайте и введи в игре команду с кодом из профиля.' },
]

export function Home() {
  const { news } = useNews(3)

  return (
    <>
      <section className="hero">
        <div className="hero__sky" aria-hidden />
        <Moon />
        <div className="container hero__content">
          <h1 className="hero__title">
            <img src={wordmark} alt={SITE.name} width={1600} height={227} />
          </h1>
          <p className="hero__tagline pixel">{SITE.tagline}</p>
          <p className="hero__desc">{SITE.description}</p>
          <div className="hero__actions">
            <CopyIp ip={SITE.serverIp} />
            <Link to="/register" className="btn btn--green">
              Начать играть
            </Link>
          </div>
          <div className="hero__status">
            <ServerStatusCard />
          </div>
        </div>
        <PixelTerrain />
      </section>

      <section className="section section--stone">
        <div className="container">
          <h2 className="section-title display">Что есть на сайте</h2>
          <div className="grid grid--3">
            {FEATURES.map((f) => (
              <Link key={f.to} to={f.to} className="panel feature">
                <div className="feature__icon">{f.icon}</div>
                <h3 className="pixel">{f.title}</h3>
                <p className="muted">{f.text}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <h2 className="section-title display">Последние новости</h2>
            <Link to="/news" className="link-arrow">
              Все новости →
            </Link>
          </div>
          <div className="grid grid--3">
            {news.map((p) => (
              <NewsCard key={p.id} post={p} compact />
            ))}
          </div>
        </div>
      </section>

      <section className="section section--dirt">
        <div className="container">
          <h2 className="section-title display">Как начать играть</h2>
          <div className="grid grid--3">
            {STEPS.map((s) => (
              <div key={s.n} className="panel step">
                <div className="step__n pixel">{s.n}</div>
                <h3>{s.title}</h3>
                <p className="muted">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
