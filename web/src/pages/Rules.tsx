import { RULES } from '../data/rules'
import { Icon } from '../components/Icon'

export function Rules() {
  return (
    <div className="container page">
      <h1 className="page-title display">Правила</h1>
      <p className="lead">Простые правила, чтобы всем было комфортно играть.</p>

      <div className="rules">
        <nav className="rules__toc">
          {RULES.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              <Icon name={s.icon} size={14} /> {s.title}
            </a>
          ))}
        </nav>
        <div className="stack">
          {RULES.map((s) => (
            <section key={s.id} id={s.id} className="panel rules__section">
              <h2 className="rules__heading">
                <Icon name={s.icon} size={20} /> {s.title}
              </h2>
              <ol className="rules__list">
                {s.rules.map((r) => (
                  <li key={r.id} id={`rule-${r.id}`}>
                    <span className="rules__num">{r.id}</span>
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
