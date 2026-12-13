import { Link } from 'react-router-dom'
import { SITE } from '../config'
import { CopyIp } from '../components/CopyIp'
import { ServerStatusCard } from '../components/ServerStatusCard'
import { Icon } from '../components/Icon'
import { SocialLinks } from '../components/Social'
import { useAuth } from '../lib/auth'
import wordmark from '../assets/brand/dreamworld.webp'
import tagline from '../assets/brand/tagline.webp'

function ModpackButton({ className = '' }: { className?: string }) {
  const { url, label } = SITE.modpack
  if (!url)
    return (
      <span className={`btn btn--primary is-soon ${className}`} aria-disabled>
        <Icon name="download" size={18} /> {label}
        <small>скоро</small>
      </span>
    )
  return (
    <a href={url} className={`btn btn--primary ${className}`} target="_blank" rel="noreferrer">
      <Icon name="download" size={18} /> {label}
    </a>
  )
}

export function Landing() {
  const { userId } = useAuth()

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
            <ModpackButton />
            <CopyIp ip={SITE.serverIp} />
          </div>
          {SITE.modpack.mirror && (
            <p className="hero__mirror">
              Fabric {SITE.version} · версия {SITE.modpack.packVersion} ·{' '}
              <a href={SITE.modpack.url} target="_blank" rel="noreferrer">
                Modrinth
              </a>{' '}
              · зеркало:{' '}
              <a href={SITE.modpack.mirror} target="_blank" rel="noreferrer">
                Google Диске
              </a>
            </p>
          )}
          <ServerStatusCard />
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
          <h2 className="section-title display reveal">Как начать</h2>
          <div className="steps">
            <div className="step reveal">
              <div className="step__n display">01</div>
              <h3>Установи сборку</h3>
              <p>
                {SITE.modpack.note}. Проще всего через{' '}
                <a href="https://modrinth.com/app" target="_blank" rel="noreferrer">
                  Modrinth App
                </a>{' '}
                или Prism Launcher: импортируй сборку и запусти.
              </p>
            </div>
            <div className="step reveal">
              <div className="step__n display">02</div>
              <h3>Зайди на сервер</h3>
              <p>
                Сетевая игра → Добавить сервер → адрес <b className="ip-inline">{SITE.serverIp}</b>
              </p>
            </div>
            <div className="step reveal">
              <div className="step__n display">03</div>
              <h3>Зарегистрируйся на сайте</h3>
              <p>Откроется кабинет игрока: новости, банк, карта Ада, мессенджер и статистика.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="cta reveal">
            <div className="cta__text">
              <h2 className="display">Кабинет игрока</h2>
              <p>Лента новостей, банк, карта дорог Ада, мессенджер и статистика — после входа на сайт.</p>
            </div>
            <div className="cta__actions">
              {userId ? (
                <Link to="/app" className="btn btn--primary">
                  Открыть кабинет
                </Link>
              ) : (
                <>
                  <Link to="/register" className="btn btn--primary">
                    Регистрация
                  </Link>
                  <Link to="/login" className="btn">
                    Войти
                  </Link>
                </>
              )}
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
        </div>
      </section>
    </>
  )
}
