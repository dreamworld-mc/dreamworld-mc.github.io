import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { deleteCity, listCities, registerCity, setMyCity, updateCity, type City } from '../../lib/cities'
import { cityColor } from '../../lib/cityColor'
import { formatDate, headUrl } from '../../lib/format'
import { Icon } from '../../components/Icon'
import { confirmDialog } from '../../components/Confirm'
import { WorldMap } from '../../components/cities/WorldMap'

type Msg = { ok: boolean; text: string } | null
const COORD = /^-?\d{1,8}$/

// Вкладка «Города»: карта мира, выбор города и регистрация своего
export function Cities() {
  const { profile: me, refreshProfile } = useAuth()
  const [params, setParams] = useSearchParams()
  const [cities, setCities] = useState<City[] | null>(null)
  const [err, setErr] = useState('')
  const [registering, setRegistering] = useState(false)
  const [draft, setDraft] = useState<{ x: number; z: number } | null>(null)
  const [q, setQ] = useState('')

  const reload = useCallback(async () => {
    if (!me) return
    try {
      setCities(await listCities(me))
    } catch (e) {
      setErr((e as Error).message)
    }
  }, [me])
  useEffect(() => {
    if (!me) return
    listCities(me)
      .then(setCities)
      .catch((e: Error) => setErr(e.message))
  }, [me])

  const approved = useMemo(() => (cities ?? []).filter((c) => c.status === 'approved'), [cities])
  const requests = (cities ?? []).filter((c) => c.is_mine && c.status !== 'approved')
  const current = approved.find((c) => c.id === me?.city_id) ?? null
  const isMayor = Boolean(current?.is_mine)
  const pending = requests.some((c) => c.status === 'pending')
  const selectedId = params.get('city') ?? current?.id ?? approved[0]?.id ?? null
  const selected = approved.find((c) => c.id === selectedId) ?? null
  const select = (id: string) => setParams({ city: id }, { replace: true })
  const people = approved.reduce((n, c) => n + c.residents, 0)
  const shown = approved
    .filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => b.residents - a.residents || a.name.localeCompare(b.name))

  if (!me) return null

  return (
    <div className="app-page cities">
      <header className="cities__head">
        <div>
          <h1 className="display">Города</h1>
          <p className="muted small">
            {approved.length} {plural(approved.length, 'город', 'города', 'городов')} · {people}{' '}
            {plural(people, 'житель', 'жителя', 'жителей')}
          </p>
        </div>
        {!registering && !isMayor && !pending && (
          <button
            className="btn btn--primary btn--small"
            onClick={() => {
              setRegistering(true)
              setDraft(null)
            }}
          >
            <Icon name="home" size={14} /> Зарегистрировать город
          </button>
        )}
      </header>

      {err && <div className="alert alert--error">{err}</div>}

      <div className="cities__status">
        {current ? (
          <div className="cstatus" style={{ '--c': cityColor(current.name) } as CSSProperties}>
            <i />
            <span>
              {isMayor ? 'Ты мэр города' : 'Ты живёшь в городе'} <b>{current.name}</b>
            </span>
            <button className="btn btn--small" onClick={() => select(current.id)}>
              Показать
            </button>
          </div>
        ) : (
          <div className="cstatus cstatus--none">
            <i />
            <span>Ты пока не живёшь в городе — выбери его на карте или зарегистрируй свой.</span>
          </div>
        )}
        {requests.map((c) => (
          <RequestRow key={c.id} c={c} reload={reload} />
        ))}
      </div>

      <div className="cities__main">
        <WorldMap
          cities={approved}
          selected={registering ? null : selectedId}
          myCity={current?.id ?? null}
          onSelect={(id) => {
            if (!registering) select(id)
          }}
          picking={registering}
          draft={registering ? draft : null}
          onPick={(x, z) => setDraft({ x, z })}
        />
        <aside className="cities__side">
          {registering ? (
            <RegisterForm
              draft={draft}
              setDraft={setDraft}
              taken={approved}
              onCancel={() => setRegistering(false)}
              onDone={async () => {
                setRegistering(false)
                await reload()
              }}
            />
          ) : selected ? (
            <CityCard
              key={selected.id}
              c={selected}
              current={current}
              reload={async () => {
                await Promise.all([reload(), refreshProfile()])
              }}
            />
          ) : cities === null ? (
            <div className="ccard ccard--empty muted">Загружаем города…</div>
          ) : (
            <div className="ccard ccard--empty">
              <b>Городов пока нет</b>
              <p className="muted small">Стань первым — зарегистрируй свой город, и он появится на карте.</p>
            </div>
          )}
        </aside>
      </div>

      {approved.length > 0 && (
        <section className="cities__list">
          <div className="cities__listhead">
            <h2>Все города</h2>
            {approved.length > 4 && (
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по названию" aria-label="Поиск города" />
            )}
          </div>
          <div className="ctiles">
            {shown.map((c) => (
              <button
                key={c.id}
                className={`ctile${c.id === selectedId && !registering ? ' is-on' : ''}`}
                style={{ '--c': cityColor(c.name) } as CSSProperties}
                onClick={() => {
                  setRegistering(false)
                  select(c.id)
                  document.querySelector('.cities__main')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
              >
                <span className="ctile__name">
                  {c.name}
                  {c.id === current?.id && <em>твой</em>}
                </span>
                <span className="ctile__faces">
                  {c.people.slice(0, 5).map((n) => (
                    <img key={n} src={headUrl(n, 32)} alt="" title={n} width={22} height={22} />
                  ))}
                  {c.residents > 5 && <small>+{c.residents - 5}</small>}
                  {c.residents === 0 && <small className="muted">пока никого</small>}
                </span>
                <span className="ctile__meta">
                  X {c.x} · Z {c.z}
                </span>
              </button>
            ))}
            {shown.length === 0 && <p className="muted small">Ничего не нашлось.</p>}
          </div>
        </section>
      )}
    </div>
  )
}

function plural(n: number, one: string, few: string, many: string) {
  const a = n % 10
  const b = n % 100
  if (a === 1 && b !== 11) return one
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few
  return many
}

// ---------------- Карточка выбранного города ----------------
function CityCard({ c, current, reload }: { c: City; current: City | null; reload: () => Promise<void> }) {
  const { profile: me } = useAuth()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const [edit, setEdit] = useState(false)
  const [copied, setCopied] = useState(false)
  const here = current?.id === c.id
  const mayorElsewhere = Boolean(current?.is_mine && !here)
  const col = cityColor(c.name)

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      await reload()
      setMsg({ ok: true, text: ok })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const settle = async () => {
    if (!me) return
    const ok = await confirmDialog({
      title: current ? `Переехать в «${c.name}»?` : `Поселиться в «${c.name}»?`,
      text: current
        ? `Ты выпишешься из города «${current.name}». В профиле будет видно новый город.`
        : 'Город появится в твоём профиле, а ты — в списке жителей.',
      ok: current ? 'Переехать' : 'Поселиться',
      icon: 'home',
    })
    if (ok) run(() => setMyCity(me, c.id), `Добро пожаловать в «${c.name}»!`)
  }
  const leave = async () => {
    if (!me) return
    const ok = await confirmDialog({ title: `Выписаться из «${c.name}»?`, ok: 'Выписаться', icon: 'logout' })
    if (ok) run(() => setMyCity(me, null), 'Ты выписался из города')
  }

  return (
    <article className="ccard" style={{ '--c': col } as CSSProperties}>
      <div className="ccard__band" />
      <header className="ccard__head">
        <h2>{c.name}</h2>
        <button
          className="ccard__coords"
          title="Скопировать координаты"
          onClick={() => {
            navigator.clipboard?.writeText(`${c.x} ~ ${c.z}`)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          <Icon name="pin" size={13} /> {copied ? 'Скопировано' : `X ${c.x} · Z ${c.z}`}
        </button>
      </header>
      {c.description ? <p className="ccard__desc">{c.description}</p> : <p className="ccard__desc muted">Мэр пока не рассказал о городе.</p>}

      <dl className="ccard__facts">
        <div>
          <dt>Мэр</dt>
          <dd>
            {c.mayor ? (
              <Link to={`/u/${encodeURIComponent(c.mayor)}`} className="ccard__mayor">
                <img src={headUrl(c.mayor, 32)} alt="" width={20} height={20} /> {c.mayor}
              </Link>
            ) : (
              'нет'
            )}
          </dd>
        </div>
        <div>
          <dt>Основан</dt>
          <dd>{formatDate(c.created_at)}</dd>
        </div>
        {c.station && (
          <div>
            <dt>Станция</dt>
            <dd>{c.station}</dd>
          </div>
        )}
      </dl>

      <div className="ccard__people">
        <span className="pf-label">
          Жители · {c.residents}
        </span>
        {c.people.length ? (
          <div className="ccard__faces">
            {c.people.map((n) => (
              <Link key={n} to={`/u/${encodeURIComponent(n)}`} title={n}>
                <img src={headUrl(n, 48)} alt={n} width={32} height={32} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted small">Здесь пока никто не живёт — будь первым.</p>
        )}
      </div>

      {msg && <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div>}

      <div className="ccard__actions">
        {here ? (
          <>
            <span className="ccard__here">
              <Icon name="home" size={14} /> {c.is_mine ? 'Ты мэр этого города' : 'Ты живёшь здесь'}
            </span>
            {c.is_mine ? (
              <button className="btn btn--small" onClick={() => setEdit(!edit)}>
                {edit ? 'Закрыть' : 'Изменить город'}
              </button>
            ) : (
              <button className="btn btn--small" disabled={busy} onClick={leave}>
                Выписаться
              </button>
            )}
          </>
        ) : mayorElsewhere ? (
          <span className="muted small">Ты мэр другого города — переехать нельзя.</span>
        ) : (
          <button className="btn btn--primary ccard__go" disabled={busy} onClick={settle}>
            {current ? 'Переехать сюда' : 'Поселиться здесь'}
          </button>
        )}
      </div>

      {edit && c.is_mine && (
        <MayorEditor
          c={c}
          onSave={(patch) => run(() => updateCity(c.id, patch), 'Город обновлён').then(() => setEdit(false))}
          busy={busy}
        />
      )}
    </article>
  )
}

function MayorEditor({
  c,
  onSave,
  busy,
}: {
  c: City
  onSave: (p: { description: string; x: number; z: number }) => void
  busy: boolean
}) {
  const [desc, setDesc] = useState(c.description ?? '')
  const [x, setX] = useState(String(c.x ?? ''))
  const [z, setZ] = useState(String(c.z ?? ''))
  const ok = COORD.test(x.trim()) && COORD.test(z.trim())
  return (
    <form
      className="city-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSave({ description: desc, x: Number(x), z: Number(z) })
      }}
    >
      <label className="field">
        <span>Описание города</span>
        <textarea rows={3} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="До 500 символов" />
      </label>
      <div className="pf-two">
        <label className="field">
          <span>X центра</span>
          <input inputMode="numeric" value={x} onChange={(e) => setX(e.target.value)} />
        </label>
        <label className="field">
          <span>Z центра</span>
          <input inputMode="numeric" value={z} onChange={(e) => setZ(e.target.value)} />
        </label>
      </div>
      {!ok && <small className="field__bad">Координаты — целые числа</small>}
      <button className="btn btn--primary btn--small" disabled={busy || !ok}>
        Сохранить
      </button>
    </form>
  )
}

// ---------------- Регистрация ----------------
function RegisterForm({
  draft,
  setDraft,
  taken,
  onCancel,
  onDone,
}: {
  draft: { x: number; z: number } | null
  setDraft: (d: { x: number; z: number } | null) => void
  taken: City[]
  onCancel: () => void
  onDone: () => Promise<void>
}) {
  const { profile: me } = useAuth()
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [xs, setXs] = useState('')
  const [zs, setZs] = useState('')
  // метка на карте ↔ поля ввода
  const [lastDraft, setLastDraft] = useState(draft)
  if (draft !== lastDraft) {
    setLastDraft(draft)
    if (draft) {
      setXs(String(draft.x))
      setZs(String(draft.z))
    }
  }
  const okX = COORD.test(xs.trim())
  const okZ = COORD.test(zs.trim())
  const nameOk = name.trim().length >= 2
  const near = okX && okZ ? taken.find((c) => Math.hypot(c.x! - Number(xs), c.z! - Number(zs)) < 300) : undefined

  const syncDraft = (x: string, z: string) => {
    if (COORD.test(x.trim()) && COORD.test(z.trim())) setDraft({ x: Number(x), z: Number(z) })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!me || !okX || !okZ || !nameOk) return
    setBusy(true)
    setErr('')
    try {
      await registerCity(me, name, desc, Number(xs), Number(zs))
      await onDone()
    } catch (er) {
      setErr((er as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="ccard creg" onSubmit={submit}>
      <div className="ccard__band" />
      <h2>Новый город</h2>
      <ol className="creg__steps">
        <li className={okX && okZ ? 'is-done' : ''}>Отметь центр города на карте или впиши координаты с экрана F3</li>
        <li className={nameOk ? 'is-done' : ''}>Придумай название</li>
        <li>Отправь заявку — администрация проверит, и ты станешь мэром</li>
      </ol>
      <div className="pf-two">
        <label className="field">
          <span>X *</span>
          <input
            inputMode="numeric"
            value={xs}
            onChange={(e) => {
              setXs(e.target.value)
              syncDraft(e.target.value, zs)
            }}
            placeholder="Целое число"
            required
          />
        </label>
        <label className="field">
          <span>Z *</span>
          <input
            inputMode="numeric"
            value={zs}
            onChange={(e) => {
              setZs(e.target.value)
              syncDraft(xs, e.target.value)
            }}
            placeholder="Целое число"
            required
          />
        </label>
      </div>
      {(xs && !okX) || (zs && !okZ) ? <small className="field__bad">Координаты — целые числа, можно с минусом</small> : null}
      {near && <small className="creg__warn">Рядом уже есть город «{near.name}» — проверь, что это не он.</small>}
      <label className="field">
        <span>Название *</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="От 2 до 32 символов" required />
      </label>
      <label className="field">
        <span>О городе</span>
        <textarea
          rows={3}
          maxLength={500}
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="Что в нём есть и кого вы ждёте — до 500 символов"
        />
      </label>
      {err && <div className="alert alert--error">{err}</div>}
      <div className="pf-actions">
        <button className="btn btn--primary btn--small" disabled={busy || !okX || !okZ || !nameOk}>
          {busy ? 'Отправляем…' : 'Отправить заявку'}
        </button>
        <button type="button" className="btn btn--small" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  )
}

function RequestRow({ c, reload }: { c: City; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className={`cstatus cstatus--${c.status}`}>
      <i />
      <span>
        {c.status === 'pending' ? (
          <>
            Заявка на город <b>{c.name}</b> ждёт проверки администрацией
          </>
        ) : (
          <>
            Город <b>{c.name}</b> не одобрили{c.reject_reason ? `: ${c.reject_reason}` : ''}
          </>
        )}
      </span>
      <button
        className="btn btn--small"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await deleteCity(c.id)
            await reload()
          } finally {
            setBusy(false)
          }
        }}
      >
        {c.status === 'pending' ? 'Отозвать' : 'Убрать'}
      </button>
    </div>
  )
}
