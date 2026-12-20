import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { City } from '../../lib/cities'
import { cityColor } from '../../lib/cityColor'
import { Icon } from '../Icon'

interface Props {
  cities: City[]
  selected: string | null
  myCity: string | null
  onSelect: (id: string) => void
  /** режим регистрации: клик по карте ставит метку нового города */
  picking?: boolean
  draft?: { x: number; z: number } | null
  onPick?: (x: number, z: number) => void
}

interface View {
  cx: number
  cz: number
  span: number
}

const STEPS = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]
const MIN_SPAN = 300
const MAX_SPAN = 120000

function fit(points: { x: number; z: number }[]): View {
  if (points.length === 0) return { cx: 0, cz: 0, span: 4000 }
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  const span = Math.min(MAX_SPAN, Math.max(1500, (Math.max(x1 - x0, z1 - z0) || 0) * 1.9))
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, span }
}

const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU')

/** Карта мира сверху: X вправо, Z вниз (север сверху), как на карте в игре. Тянуть — двигать, колесо или щипок — масштаб. */
export function WorldMap({ cities, selected, myCity, onSelect, picking, draft, onPick }: Props) {
  const placed = useMemo(() => cities.filter((c) => c.x !== null && c.z !== null), [cities])
  const home = useMemo(() => fit([{ x: 0, z: 0 }, ...placed.map((c) => ({ x: c.x!, z: c.z! }))]), [placed])
  const [view, setView] = useState<View>(home)
  const [size, setSize] = useState(600)
  const [hover, setHover] = useState<{ x: number; z: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; city: string | null } | null>(null)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; span: number } | null>(null)

  // подстроиться под новые города (первая загрузка)
  const fitted = useRef(false)
  useEffect(() => {
    if (!fitted.current && placed.length) {
      fitted.current = true
      setView(home)
    }
  }, [home, placed.length])

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize(el.clientWidth || 600))
    ro.observe(el)
    setSize(el.clientWidth || 600)
    return () => ro.disconnect()
  }, [])

  const k = view.span / size // блоков на пиксель
  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const r = svg.current!.getBoundingClientRect()
      return {
        x: view.cx - view.span / 2 + ((clientX - r.left) / r.width) * view.span,
        z: view.cz - view.span / 2 + ((clientY - r.top) / r.height) * view.span,
      }
    },
    [view],
  )

  const zoomAt = useCallback((factor: number, at?: { x: number; z: number }) => {
    setView((v) => {
      const span = Math.min(MAX_SPAN, Math.max(MIN_SPAN, v.span * factor))
      const f = span / v.span
      const p = at ?? { x: v.cx, z: v.cz }
      return { span, cx: p.x - (p.x - v.cx) * f, cz: p.z - (p.z - v.cz) * f }
    })
  }, [])

  // колесо — масштаб под курсором (страница при этом не прокручивается)
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAt(e.deltaY > 0 ? 1.18 : 1 / 1.18, toWorld(e.clientX, e.clientY))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt, toWorld])

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    svg.current!.setPointerCapture(e.pointerId)
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), span: view.span }
      drag.current = null
      return
    }
    const city = (e.target as Element).closest('[data-city]')?.getAttribute('data-city') ?? null
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false, city }
  }
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const w = toWorld(e.clientX, e.clientY)
    setHover({ x: Math.round(w.x), z: Math.round(w.z) })
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch.current && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      const span = Math.min(MAX_SPAN, Math.max(MIN_SPAN, (pinch.current.span * pinch.current.d) / Math.max(d, 1)))
      setView((v) => ({ ...v, span }))
      return
    }
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 5) return
    d.moved = true
    const r = svg.current!.getBoundingClientRect()
    const kk = d.view.span / r.width
    setView({ ...d.view, cx: d.view.cx - dx * kk, cz: d.view.cz - dy * kk })
  }
  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    touches.current.delete(e.pointerId)
    if (touches.current.size < 2) pinch.current = null
    const d = drag.current
    drag.current = null
    if (!d || d.moved) return
    if (picking && onPick) {
      const w = toWorld(e.clientX, e.clientY)
      onPick(Math.round(w.x), Math.round(w.z))
    } else if (d.city) onSelect(d.city)
  }

  // сетка с «круглым» шагом, ~6 линий на экран
  const step = STEPS.find((s) => view.span / s <= 7) ?? STEPS[STEPS.length - 1]
  const x0 = view.cx - view.span / 2
  const z0 = view.cz - view.span / 2
  const lines: number[] = []
  for (let v = Math.ceil(x0 / step) * step; v <= x0 + view.span; v += step) lines.push(v)
  const rows: number[] = []
  for (let v = Math.ceil(z0 / step) * step; v <= z0 + view.span; v += step) rows.push(v)
  const px = (n: number) => n * k

  // подпись не уезжает за край карты (шрифт моноширинный: ширина ≈ кегль × число букв)
  const labelX = (x: number, text: string, font: number) => {
    const half = (text.length * font * 1.02) / 2 + px(8)
    return Math.min(Math.max(x, x0 + half), x0 + view.span - half)
  }
  const labelY = (y: number) => Math.max(y, z0 + px(22))

  // выбранный город рисуем последним, чтобы он был сверху
  const order = [...placed].sort((a, b) => Number(a.id === selected) - Number(b.id === selected))

  return (
    <div className={`wmap${picking ? ' is-picking' : ''}`} ref={box}>
      <svg
        ref={svg}
        className="wmap__svg"
        viewBox={`${x0} ${z0} ${view.span} ${view.span}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="Карта городов"
      >
        <defs>
          <pattern id="wmap-dots" width={step / 5} height={step / 5} patternUnits="userSpaceOnUse">
            <rect width={px(1.5)} height={px(1.5)} fill="rgba(255,255,255,0.05)" />
          </pattern>
        </defs>
        <rect x={x0} y={z0} width={view.span} height={view.span} fill="url(#wmap-dots)" />
        {lines.map((v) => (
          <line key={'x' + v} x1={v} x2={v} y1={z0} y2={z0 + view.span} className="wmap__grid" strokeWidth={px(1)} />
        ))}
        {rows.map((v) => (
          <line key={'z' + v} y1={v} y2={v} x1={x0} x2={x0 + view.span} className="wmap__grid" strokeWidth={px(1)} />
        ))}
        {/* оси и спавн */}
        <line x1={0} x2={0} y1={z0} y2={z0 + view.span} className="wmap__axis" strokeWidth={px(1)} strokeDasharray={`${px(4)} ${px(4)}`} />
        <line y1={0} y2={0} x1={x0} x2={x0 + view.span} className="wmap__axis" strokeWidth={px(1)} strokeDasharray={`${px(4)} ${px(4)}`} />
        <rect x={-px(4)} y={-px(4)} width={px(8)} height={px(8)} className="wmap__spawn" strokeWidth={px(2)} />
        <text x={px(8)} y={px(16)} fontSize={px(10)} className="wmap__spawnlabel">
          0, 0
        </text>

        {order.map((c) => {
          const s = px(10 + Math.min(8, c.residents * 1.5))
          const on = c.id === selected
          const col = cityColor(c.name)
          return (
            <g
              key={c.id}
              data-city={c.id}
              className={`wmap__city${on ? ' is-on' : ''}${c.id === myCity ? ' is-mine' : ''}`}
              style={{ color: col }}
            >
              <circle cx={c.x!} cy={c.z!} r={s * 1.6} className="wmap__glow" />
              {on && <circle cx={c.x!} cy={c.z!} r={s} className="wmap__ring" strokeWidth={px(2)} />}
              <rect
                x={c.x! - s / 2}
                y={c.z! - s / 2}
                width={s}
                height={s}
                className="wmap__dot"
                strokeWidth={px(2)}
              />
              {/* невидимая область побольше — по маленькой точке легко промахнуться пальцем */}
              <rect x={c.x! - px(18)} y={c.z! - px(18)} width={px(36)} height={px(36)} fill="transparent" />
              <text
                x={labelX(c.x!, c.name, px(on ? 12 : 10))}
                y={labelY(c.z! - s / 2 - px(8))}
                fontSize={px(on ? 12 : 10)}
                className="wmap__label"
                strokeWidth={px(4)}
              >
                {c.name}
              </text>
            </g>
          )
        })}

        {draft && (
          <g className="wmap__draft">
            <rect x={draft.x - px(9)} y={draft.z - px(9)} width={px(18)} height={px(18)} strokeWidth={px(2)} strokeDasharray={`${px(3)} ${px(3)}`} />
            <rect x={draft.x - px(3)} y={draft.z - px(3)} width={px(6)} height={px(6)} />
            <text
              x={labelX(draft.x, 'Новый город', px(10))}
              y={draft.z + px(26)}
              fontSize={px(10)}
              className="wmap__label wmap__label--draft"
              strokeWidth={px(4)}
            >
              Новый город
            </text>
          </g>
        )}
      </svg>

      <div className="wmap__compass" aria-hidden>
        <b>С</b>
        <span>−Z</span>
      </div>
      <div className="wmap__tools">
        <button type="button" onClick={() => zoomAt(1 / 1.5)} aria-label="Приблизить">
          +
        </button>
        <button type="button" onClick={() => zoomAt(1.5)} aria-label="Отдалить">
          −
        </button>
        <button type="button" onClick={() => setView(home)} aria-label="Показать все города" title="Показать все города">
          <Icon name="expand" size={14} />
        </button>
      </div>
      <div className="wmap__info">
        {hover ? (
          <span>
            X {fmt(hover.x)} · Z {fmt(hover.z)}
          </span>
        ) : (
          <span>{picking ? 'Нажми на карту, где стоит город' : 'Тяни карту, колесо — масштаб'}</span>
        )}
        <span className="wmap__scale">
          <i style={{ width: step / k }} /> {fmt(step)} блоков
        </span>
      </div>
    </div>
  )
}
