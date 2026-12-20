import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import { PublicLayout } from './components/PublicLayout'
import { AppLayout } from './components/AppLayout'
import { Landing } from './pages/Landing'
import { Rules } from './pages/Rules'
import { News } from './pages/News'
import { Login, Register } from './pages/Auth'
import { NotFound } from './pages/NotFound'
import { Player } from './pages/Player'
import { Feed } from './pages/app/Feed'
import { Profile } from './pages/app/Profile'
import { Admin } from './pages/app/Admin'
import { Bank, NetherMap, Stats } from './pages/app/Placeholders'
import { Cities } from './pages/app/Cities'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          {/* Гостевая часть */}
          <Route element={<PublicLayout />}>
            <Route index element={<Landing />} />
            <Route path="news" element={<News />} />
            <Route path="rules" element={<Rules />} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="u/:nick" element={<Player />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          {/* Кабинет игрока — только после входа */}
          <Route path="app" element={<AppLayout />}>
            <Route index element={<Feed />} />
            <Route path="nether" element={<NetherMap />} />
            <Route path="bank" element={<Bank />} />
            <Route path="cities" element={<Cities />} />
            <Route path="stats" element={<Stats />} />
            <Route path="profile" element={<Profile />} />
            <Route path="admin" element={<Admin />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
