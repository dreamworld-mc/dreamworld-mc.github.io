import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { getPlayerProfile, type PublicProfile } from '../lib/profile'
import { PlayerCard } from '../components/profile/PlayerCard'
import { Icon } from '../components/Icon'

// Публичная страница игрока: /u/ник — видна всем, даже гостям
export function Player() {
  const { nick = '' } = useParams()
  const { profile: me } = useAuth()
  const [p, setP] = useState<PublicProfile | null | undefined>(undefined)
  const [err, setErr] = useState('')

  const load = useCallback(() => {
    getPlayerProfile(nick, me)
      .then(setP)
      .catch((e: Error) => {
        setErr(e.message)
        setP(null)
      })
  }, [nick, me])

  useEffect(() => {
    setP(undefined)
    load()
  }, [load])

  useEffect(() => {
    document.title = `${nick} — DreamWorld`
    return () => {
      document.title = 'DreamWorld'
    }
  }, [nick])

  return (
    <section className="section section--player">
      <div className="container container--player">
        {p === undefined ? (
          <div className="pcard pcard--loading" aria-busy />
        ) : p === null ? (
          <div className="panel player-missing">
            <h1>Игрок не найден</h1>
            <p className="muted">{err || `На сайте нет игрока с ником «${nick}», или его заявку ещё не одобрили.`}</p>
            <Link className="btn btn--small" to="/news">
              <Icon name="left" size={14} /> К новостям
            </Link>
          </div>
        ) : (
          <>
            <PlayerCard p={p} me={me} onChanged={load} />
            {p.is_me && (
              <div className="player-own">
                <Link className="btn btn--small" to="/app/profile">
                  Настроить профиль
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
