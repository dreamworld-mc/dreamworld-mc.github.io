import { Link } from 'react-router-dom'
import { SITE } from '../config'
import { CopyIp } from '../components/CopyIp'
import { ServerStatusCard } from '../components/ServerStatusCard'
import { Icon, type IconName } from '../components/Icon'
import { SocialLinks } from '../components/Social'
import wordmark from '../assets/brand/dreamworld.webp'
import tagline from '../assets/brand/tagline.webp'

// Коротко и по делу — то, что игрок хочет узнать первым
const FACTS: { label: string; value: string; note: string }[] = [
  { label: 'Версия', value: SITE.version, note: SITE.edition },
  { label: 'Сборка', value: `v${SITE.modpack.packVersion}`, note: `${SITE.loader}, рекомендуем` },
  { label: 'Вход', value: 'Заявка', note: 'Белый список' },
  { label: 'Валюта', value: 'АР', note: 'Торговля между игроками' },
]

// О сервере — по приветствию из Telegram-канала
const ABOUT: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'leaf',
    title: 'Почти ванильное выживание',
    text: 'Игра остаётся такой, какой ты её любишь. Мы добавили лишь несколько датапаков, которые делают её чуточку удобнее.',
  },
  {
    icon: 'heart',
    title: 'Дружное комьюнити',
    text: 'На сервере играют добрые и отзывчивые люди. Новичку всегда подскажут и помогут освоиться.',
  },
  {
    icon: 'portal',
    title: 'Города игроков',
    text: 'При первом заходе пройди через портал на спавне — он приведёт к городам, которые уже построили игроки. Вступай в любой или основывай свой.',
  },
  {
    icon: 'coin',
    title: 'Своя экономика',
    text: 'Валюта сервера — АР. Все товары продают сами игроки, а скоро на спавне появится торговая зона.',
  },
]

const ext = { target: '_blank', rel: 'noreferrer' }

export function Landing() {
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
            <Link to="/register" className="btn btn--primary">
              <Icon name="mail" size={18} /> Подать заявку
            </Link>
            <a href={SITE.modpack.url} className="btn" {...ext}>
              <Icon name="download" size={18} /> Скачать сборку
            </a>
          </div>
          <div className="hero__ip">
            <CopyIp ip={SITE.serverIp} />
            <ServerStatusCard />
          </div>
        </div>
      </section>

      <section className="facts-wrap">
        <div className="container">
          <div className="facts">
            {FACTS.map((f, i) => (
              <div key={f.label} className="fact reveal" style={{ transitionDelay: `${i * 0.06}s` }}>
                <span className="fact__label">{f.label}</span>
                <b className="fact__value display">{f.value}</b>
                <span className="fact__note">{f.note}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title display reveal">О сервере</h2>
          <div className="about">
            {ABOUT.map((a, i) => (
              <div key={a.title} className="about__item reveal" style={{ transitionDelay: `${i * 0.06}s` }}>
                <Icon name={a.icon} size={27} />
                <h3>{a.title}</h3>
                <p>{a.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {SITE.screenshots.length > 0 && (
        <section className="section">
          <div className="container">
            <h2 className="section-title display reveal">Скриншоты</h2>
            <div className="gallery">
              {SITE.screenshots.map((s) => (
                <figure key={s.src} className="gallery__item reveal">
                  <img src={`${import.meta.env.BASE_URL}${s.src}`} alt={s.caption ?? ''} loading="lazy" />
                  {s.caption && <figcaption>{s.caption}</figcaption>}
                </figure>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="section">
        <div className="container">
          <h2 className="section-title display reveal">Как попасть на сервер</h2>
          <div className="steps steps--4">
            <div className="step reveal">
              <div className="step__n display">01</div>
              <h3>Прочитай Конституцию</h3>
              <p>Познакомься с правилами сервера. Главное — быть адекватным и уважать других игроков.</p>
              <Link to="/rules" className="step__link">
                Открыть правила →
              </Link>
            </div>
            <div className="step reveal">
              <div className="step__n display">02</div>
              <h3>Подай заявку</h3>
              <p>
                Расскажи, откуда узнал о сервере, какие у тебя планы и чем будешь полезен. Можно приложить скриншоты
                своих построек.
              </p>
              <Link to="/register" className="step__link">
                Заполнить заявку →
              </Link>
            </div>
            <div className="step reveal">
              <div className="step__n display">03</div>
              <h3>Установи сборку</h3>
              <p>
                Для приятной игры рекомендуем нашу сборку на {SITE.loader} для версии {SITE.version}.
              </p>
              <span className="step__link">
                <a href={SITE.modpack.url} {...ext}>
                  Modrinth
                </a>{' '}
                ·{' '}
                <a href={SITE.modpack.mirror} {...ext}>
                  Google Диск
                </a>
              </span>
            </div>
            <div className="step reveal">
              <div className="step__n display">04</div>
              <h3>Заходи в игру</h3>
              <p>Когда администрация одобрит заявку, тебя добавят на сервер и откроют кабинет на сайте.</p>
            </div>
          </div>
          <p className="note reveal">
            <Icon name="user" size={16} /> Друзья тоже подают свою заявку — каждый игрок проходит отбор отдельно.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title display reveal">Сообщество</h2>
          <p className="section-lead reveal">
            В Discord мы просто общаемся и хорошо проводим время, а в Telegram публикуем новости, скриншоты и анонсы
            ивентов.
          </p>
          <div className="socials reveal">
            <SocialLinks big />
          </div>
          <p className="contact reveal">
            По любым вопросам и проблемам пиши{' '}
            <a href={SITE.contact.url} {...ext}>
              {SITE.contact.label}
            </a>
          </p>
        </div>
      </section>
    </>
  )
}
