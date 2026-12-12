import { Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { Header } from './Header'
import { Footer } from './Footer'
import { isDemo } from '../lib/supabase'

export function Layout() {
  const { pathname } = useLocation()
  useEffect(() => window.scrollTo(0, 0), [pathname])

  return (
    <div className="app">
      <Header />
      {isDemo && (
        <div className="demo-bar">
          Демо-режим: база данных не подключена. Вход и сохранение данных недоступны.
        </div>
      )}
      <main className="main">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
