import { useEffect } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { SITE } from '../config'
import { useAuth } from '../lib/auth'
import { isDemo } from '../lib/supabase'
import { headUrl } from '../lib/format'
import { Icon, type IconName } from './Icon'
import { useReveal } from '../lib/useReveal'
import dwLogo from '../assets/brand/dw.webp'

const NAV: { to: string; label: string; short: string; icon: IconName; end?: boolean }[] = [
  { to: '/app', label: 'Лента новостей', short: 'Лента', icon: 'news', end: true },
  { to: '/app/nether', label: 'Карта Ада', short: 'Карта', icon: 'flame' },
  { to: '/app/bank', label: 'Банк', short: 'Банк', icon: 'coin' },
  { to: '/app/messenger', label: 'Мессенджер', short: 'Чаты', icon: 'chat' },
  { to: '/app/stats', label: 'Статистика', short: 'Стата', icon: 'chart' },
  { to: '/app/profile', label: 'Профиль', short: 'Профиль', icon: 'user' },
]

const ROLE_LABEL = { player: 'Игрок', moderator: 'Модератор', admin: 'Администратор' }

// Оболочка кабинета игрока: боковое меню на компьютере, нижняя панель на телефоне
export function AppLayout() {
  const { userId, profile, loading, signOut } = useAuth()
  const location = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])
  useReveal(location.pathname)

  if (loading) return <div className="app-loading">Загрузка…</div>
  if (!userId) return <Navigate to="/login" replace state={{ from: location.pathname }} />

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link to="/" className="sidebar__brand">
          <img src={dwLogo} alt="" width={47} height={30} />
          <span>{SITE.name}</span>
        </Link>
        <nav className="sidebar__nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `sidebar__link ${isActive ? 'is-active' : ''}`}>
              <Icon name={n.icon} size={18} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar__bottom">
          {profile && (
            <Link to="/app/profile" className="sidebar__user">
              <img src={headUrl(profile.nickname, 64)} alt="" width={36} height={36} />
              <span>
                <b>{profile.nickname}</b>
                <small>{ROLE_LABEL[profile.role]}</small>
              </span>
            </Link>
          )}
          <button className="sidebar__link sidebar__logout" onClick={signOut}>
            <Icon name="logout" size={18} />
            Выйти
          </button>
        </div>
      </aside>

      <header className="topbar">
        <Link to="/" className="sidebar__brand">
          <img src={dwLogo} alt="" width={39} height={25} />
          <span>{SITE.name}</span>
        </Link>
        {profile && (
          <Link to="/app/profile" className="topbar__user">
            <img src={headUrl(profile.nickname, 64)} alt={profile.nickname} width={30} height={30} />
          </Link>
        )}
      </header>

      <main className="shell__main">
        {isDemo && <div className="demo-note">Демо-режим: данные не сохраняются, база ещё не подключена.</div>}
        <div key={location.pathname} className="route">
          <Outlet />
        </div>
      </main>

      <nav className="tabbar">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `tabbar__item ${isActive ? 'is-active' : ''}`}>
            <Icon name={n.icon} size={20} />
            <span>{n.short}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
