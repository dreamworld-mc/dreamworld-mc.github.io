import { RULES } from '../data/rules'

export function Rules() {
  return (
    <div className="container page">
      <h1 className="page-title display">
        <span className="page-title__icon">📜</span> Правила
      </h1>
      <p className="lead">Простые правила, чтобы всем было комфортно играть.</p>

      <div className="rules">
        <nav className="panel rules__toc">
          {RULES.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.icon} {s.title}
            </a>
          ))}
        </nav>
        <div className="stack">
          {RULES.map((s) => (
            <section key={s.id} id={s.id} className="panel rules__section">
              <h2 className="pixel">
                {s.icon} {s.title}
              </h2>
              <ol className="rules__list">
                {s.rules.map((r) => (
                  <li key={r.id} id={`rule-${r.id}`}>
                    <span className="rules__num pixel">{r.id}</span>
                    <div>
                      <p>{r.text}</p>
                      {r.punishment && <span className="tag tag--red">{r.punishment}</span>}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
