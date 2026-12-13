import { SITE } from '../config'
import { CopyIp } from '../components/CopyIp'
import { ServerStatusCard } from '../components/ServerStatusCard'
import { Icon, type IconName } from '../components/Icon'
import { SocialLinks } from '../components/Social'
import wordmark from '../assets/brand/dreamworld.webp'
import tagline from '../assets/brand/tagline.webp'

// Коротко о сервере — по приветствию из Telegram-канала
const ABOUT: { icon: IconName; title: string; text: string }[] = [
  { icon: 'leaf', title: 'Почти ваниль', text: 'Пара датапаков, игра не меняется' },
  { icon: 'heart', title: 'Добрые игроки', text: 'Здесь всегда помогут новичку' },
  { icon: 'portal', title: 'Города игроков', text: 'Портал на спавне ведёт к ним' },
  { icon: 'coin', title: 'Валюта — АР', text: 'Торговля между игроками' },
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
            <a href={SITE.apply.url} className="btn btn--primary" {...ext}>
              <Icon name="mail" size={18} /> Подать заявку
            </a>
            <a href={SITE.modpack.url} className="btn" {...ext}>
              <Icon name="download" size={18} /> Сборка
            </a>
          </div>
          <div className="hero__ip">
            <CopyIp ip={SITE.serverIp} />
            <ServerStatusCard />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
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
          <h2 className="section-title display reveal">Как попасть</h2>
          <div className="steps">
            <div className="step reveal">
              <div className="step__n display">01</div>
              <h3>Подай заявку</h3>
              <p>
                <a href={SITE.apply.url} {...ext}>
                  {SITE.apply.hint}
                </a>
              </p>
            </div>
            <div className="step reveal">
              <div className="step__n display">02</div>
              <h3>Установи сборку</h3>
              <p>
                {SITE.loader} {SITE.version} ·{' '}
                <a href={SITE.modpack.url} {...ext}>
                  Modrinth
                </a>{' '}
                ·{' '}
                <a href={SITE.modpack.mirror} {...ext}>
                  Google Диск
                </a>
              </p>
            </div>
            <div className="step reveal">
              <div className="step__n display">03</div>
              <h3>Заходи в игру</h3>
              <p>Пройди через портал на спавне и загляни в города</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section-title display reveal">Сообщество</h2>
          <div className="socials reveal">
            <SocialLinks big />
          </div>
          <p className="contact reveal">
            Остались вопросы? Пиши{' '}
            <a href={SITE.contact.url} {...ext}>
              {SITE.contact.label}
            </a>
          </p>
        </div>
      </section>
    </>
  )
}
