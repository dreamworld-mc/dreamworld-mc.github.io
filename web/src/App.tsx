import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './lib/auth'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { News } from './pages/News'
import { Rules } from './pages/Rules'
import { Login, Register } from './pages/Auth'
import { Profile } from './pages/Profile'
import { Bank, Messenger, NetherMap, NotFound, Stats } from './pages/Placeholders'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="news" element={<News />} />
            <Route path="rules" element={<Rules />} />
            <Route path="nether" element={<NetherMap />} />
            <Route path="bank" element={<Bank />} />
            <Route path="messenger" element={<Messenger />} />
            <Route path="stats" element={<Stats />} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="profile" element={<Profile />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
