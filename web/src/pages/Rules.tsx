import { RULES, RULES_FOOTNOTE, RULES_LEAD, RULES_SUMMARY, RULES_TITLE } from '../data/rules'
import { Icon } from '../components/Icon'

export function Rules() {
  return (
    <div className="container page rules-page">
      <h1 className="page-title display">{RULES_TITLE}</h1>
      <p className="lead">{RULES_LEAD}</p>

      <div className="rules-summary reveal">
        <span className="rules-summary__title">Главное</span>
        <ul>
          {RULES_SUMMARY.map((r) => (
            <li key={r.text} className={r.ok ? 'is-ok' : ''}>
              <Icon name={r.icon} size={18} />
              {r.text}
            </li>
          ))}
        </ul>
      </div>

      <div className="rules-acc">
        {RULES.map((s, i) => (
          <details key={s.id} id={s.id} className="rules-acc__item reveal">
            <summary>
              <span className="rules-acc__n display">{i + 1}</span>
              <span className="rules-acc__title">{s.title}</span>
              <span className="rules-acc__count">{s.rules.length}</span>
              <span className="rules-acc__chev" aria-hidden>
                ›
              </span>
            </summary>
            <div className="rules-acc__body">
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
            </div>
          </details>
        ))}
      </div>
      <p className="rules__footnote reveal">{RULES_FOOTNOTE}</p>
    </div>
  )
}
