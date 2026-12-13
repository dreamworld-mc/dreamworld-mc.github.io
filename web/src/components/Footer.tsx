import { Link } from 'react-router-dom'
import { SITE } from '../config'
import { SocialLinks } from './Social'
import wordmark from '../assets/brand/dreamworld.webp'

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <div>
          <img src={wordmark} alt={SITE.name} className="footer__logo" />
          <p className="muted">{SITE.tagline}</p>
        </div>
        <div className="footer__links">
          <Link to="/rules">Правила</Link>
          <Link to="/login">Вход</Link>
          <SocialLinks />
        </div>
        <p className="footer__note">
          Не является официальным продуктом Minecraft. Не одобрено и не связано с Mojang или Microsoft.
        </p>
      </div>
    </footer>
  )
}
