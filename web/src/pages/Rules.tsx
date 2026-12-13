import { RULES, RULES_FOOTNOTE, RULES_LEAD, RULES_TITLE } from '../data/rules'
import { Icon } from '../components/Icon'

export function Rules() {
  return (
    <div className="container page">
      <h1 className="page-title display">{RULES_TITLE}</h1>
      <p className="lead">{RULES_LEAD}</p>

      <div className="rules">
        <nav className="rules__toc">
          {RULES.map((s, i) => (
            <a key={s.id} href={`#${s.id}`}>
              <span className="rules__toc-n">{i + 1}</span> {s.title}
            </a>
          ))}
        </nav>
        <div className="stack">
          {RULES.map((s, i) => (
            <section key={s.id} id={s.id} className="panel rules__section reveal">
              <h2 className="rules__heading">
                <Icon name={s.icon} size={20} />
                <span>
                  <span className="rules__heading-n">{i + 1}.</span> {s.title}
                </span>
              </h2>
              <ol className="rules__list">
                {s.rules.map((r) => (
                  <li key={r.id} id={`rule-${r.id}`} className={r.id.split('.').length > 2 ? 'is-sub' : ''}>
                    <span className="rules__num">{r.id}</span>
                    <p>
                      {r.text}
                      {r.link && (
                        <>
                          {' '}
                          Писать:{' '}
                          <a href={r.link.href} target="_blank" rel="noreferrer">
                            {r.link.label}
                          </a>
                          .
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
              {s.punishments && (
                <div className="rules__punish">
                  <span className="rules__punish-title">Наказание</span>
                  <ul>
                    {s.punishments.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}
          <p className="rules__footnote">{RULES_FOOTNOTE}</p>
        </div>
      </div>
    </div>
  )
}
