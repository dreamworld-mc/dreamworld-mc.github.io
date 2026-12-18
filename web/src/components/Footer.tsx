import { Link } from 'react-router-dom'
import { SITE } from '../config'
import { SocialLinks } from './Social'
import wordmark from '../assets/brand/dreamworld.webp'

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <div className="footer__brand">
          <img src={wordmark} alt={SITE.name} className="footer__logo" />
          <p>{SITE.tagline}</p>
        </div>
        <nav className="footer__nav">
          <Link to="/news">Новости</Link>
          <Link to="/rules">Правила</Link>
          <Link to="/register">Подать заявку</Link>
          <Link to="/login">Вход</Link>
        </nav>
        <div className="footer__social">
          <SocialLinks />
        </div>
        <p className="footer__note">
          Не является официальным продуктом Minecraft. Не одобрено и не связано с Mojang или Microsoft.
        </p>
      </div>
    </footer>
  )
}
