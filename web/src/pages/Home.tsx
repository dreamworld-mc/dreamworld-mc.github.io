import { Link } from 'react-router-dom'
import { SITE } from '../config'
import { CopyIp } from '../components/CopyIp'
import { ServerStatusCard } from '../components/ServerStatusCard'
import { NewsCard } from '../components/NewsCard'
import { Icon, type IconName } from '../components/Icon'
import { useNews } from '../lib/useNews'
import wordmark from '../assets/brand/dreamworld.webp'
import tagline from '../assets/brand/tagline.webp'

const FEATURES: { to: string; icon: IconName; title: string; text: string }[] = [
  { to: '/news', icon: 'news', title: 'Новости', text: 'Обновления, ивенты и важные объявления сервера.' },
  { to: '/bank', icon: 'coin', title: 'Банк', text: 'Счета, переводы и история операций между игроками.' },
  { to: '/nether', icon: 'flame', title: 'Карта Ада', text: 'Схема дорог в Аду в стиле метро: станции и ветки.' },
  { to: '/messenger', icon: 'chat', title: 'Мессенджер', text: 'Личные сообщения и чаты прямо на сайте.' },
  { to: '/stats', icon: 'chart', title: 'Статистика', text: 'Время в игре, достижения и рейтинги игроков.' },
  { to: '/rules', icon: 'scroll', title: 'Правила', text: 'Что можно и чего нельзя делать на сервере.' },
]

const STEPS = [
  { title: 'Запусти Minecraft', text: `Версия ${SITE.version}. Подойдёт лицензия или любой лаунчер.` },
  { title: 'Добавь сервер', text: 'Сетевая игра → Добавить → вставь адрес сервера.' },
  { title: 'Привяжи аккаунт', text: 'Зарегистрируйся на сайте и введи в игре команду с кодом из профиля.' },
]

export function Home() {
  const { news } = useNews(3)

  return (
    <>
      <section className="hero">
        <div className="container hero__content">
          <h1 className="hero__logo">
            <img className="hero__wordmark" src={wordmark} alt={SITE.name} width={1600} height={227} />
            <img className="hero__tagline" src={tagline} alt={SITE.tagline} width={1024} height={187} />
          </h1>
          <p className="hero__desc">{SITE.description}</p>
          <div className="hero__actions">
            <CopyIp ip={SITE.serverIp} />
            <Link to="/register" className="btn btn--primary">
              Начать играть
            </Link>
          </div>
          <ServerStatusCard />
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title display">Возможности</h2>
          <div className="grid grid--3">
            {FEATURES.map((f) => (
              <Link key={f.to} to={f.to} className="panel feature">
                <Icon name={f.icon} size={27} className="feature__icon" />
                <h3>{f.title}</h3>
                <p>{f.text}</p>
                <span className="feature__arrow">→</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <h2 className="section-title display">Новости</h2>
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

      <section className="section">
        <div className="container">
          <h2 className="section-title display">Как начать</h2>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div key={s.title} className="step">
                <div className="step__n display">0{i + 1}</div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
