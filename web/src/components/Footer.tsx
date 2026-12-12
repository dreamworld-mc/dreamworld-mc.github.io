import { Link } from 'react-router-dom'
import { SITE } from '../config'

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <div>
          <div className="display footer__title">{SITE.name}</div>
          <p className="muted">{SITE.tagline}</p>
        </div>
        <div className="footer__links">
          <Link to="/rules">Правила</Link>
          <Link to="/news">Новости</Link>
          {SITE.links.discord && <a href={SITE.links.discord} target="_blank" rel="noreferrer">Discord</a>}
          {SITE.links.telegram && <a href={SITE.links.telegram} target="_blank" rel="noreferrer">Telegram</a>}
        </div>
        <p className="muted footer__note">
          Не является официальным продуктом Minecraft. Не одобрено и не связано с Mojang или Microsoft.
        </p>
      </div>
    </footer>
  )
}
