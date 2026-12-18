import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { SITE } from '../config'
import { useAuth } from '../lib/auth'
import { SocialLinks } from './Social'
import { Footer } from './Footer'
import { useReveal } from '../lib/useReveal'
import dwLogo from '../assets/brand/dw.webp'

// Оболочка для гостевых страниц: главная, правила, вход
export function PublicLayout() {
  const { pathname } = useLocation()
  const { userId } = useAuth()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  useReveal(pathname)

  return (
    <div className="app">
      <header className="header">
        <div className="container header__inner">
          <Link to="/" className="header__brand">
            <img src={dwLogo} alt="" width={47} height={30} className="header__logo" />
            <span className="header__name">{SITE.name}</span>
          </Link>
          <nav className="header__nav">
            <NavLink to="/news" className={({ isActive }) => `header__link ${isActive ? 'is-active' : ''}`}>
              Новости
            </NavLink>
            <NavLink to="/rules" className={({ isActive }) => `header__link ${isActive ? 'is-active' : ''}`}>
              Правила
            </NavLink>
          </nav>
          <div className="header__actions">
            <div className="header__social">
              <SocialLinks />
            </div>
            {userId ? (
              <Link to="/app" className="btn btn--small btn--primary">
                Кабинет
              </Link>
            ) : (
              <Link to="/login" className="btn btn--small">
                Войти
              </Link>
            )}
          </div>
        </div>
      </header>
      <main className="main">
        <div key={pathname} className="route">
          <Outlet />
        </div>
      </main>
      <Footer />
    </div>
  )
}
