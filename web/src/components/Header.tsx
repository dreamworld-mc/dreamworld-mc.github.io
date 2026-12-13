import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { SITE } from '../config'
import { useAuth } from '../lib/auth'
import { headUrl } from '../lib/format'
import dwLogo from '../assets/brand/dw.webp'

const NAV = [
  { to: '/', label: 'Главная', end: true },
  { to: '/news', label: 'Новости' },
  { to: '/rules', label: 'Правила' },
  { to: '/nether', label: 'Карта Ада' },
  { to: '/bank', label: 'Банк' },
  { to: '/messenger', label: 'Мессенджер' },
  { to: '/stats', label: 'Статистика' },
]

export function Header() {
  const [open, setOpen] = useState(false)
  const { session, profile } = useAuth()

  return (
    <header className="header">
      <div className="container header__inner">
        <Link to="/" className="header__brand" onClick={() => setOpen(false)}>
          <img src={dwLogo} alt="" width={50} height={32} className="header__logo" />
          <span className="header__name">{SITE.name}</span>
        </Link>

        <nav className={`header__nav ${open ? 'is-open' : ''}`}>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `header__link ${isActive ? 'is-active' : ''}`}
              onClick={() => setOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="header__actions">
          {session ? (
            <Link to="/profile" className="user-chip" onClick={() => setOpen(false)}>
              {profile && <img src={headUrl(profile.nickname, 32)} alt="" width={24} height={24} />}
              <span>{profile?.nickname ?? 'Профиль'}</span>
            </Link>
          ) : (
            <Link to="/login" className="btn btn--small" onClick={() => setOpen(false)}>
              Войти
            </Link>
          )}
          <button
            className="header__burger"
            aria-label="Меню"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </div>
    </header>
  )
}
