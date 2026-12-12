import { useMemo } from 'react'

// Декоративный пиксельный ландшафт для шапки главной страницы
const COLS = 64
const ROWS = 14

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

export function PixelTerrain() {
  const cells = useMemo(() => {
    const out: { x: number; y: number; c: string }[] = []
    let h = 6
    for (let x = 0; x < COLS; x++) {
      h += Math.round((rand(x) - 0.5) * 2.2)
      h = Math.max(3, Math.min(9, h))
      const top = ROWS - h
      for (let y = top; y < ROWS; y++) {
        let c: string
        if (y === top) c = rand(x * 7 + y) > 0.5 ? '#5bd35b' : '#4cc24c'
        else if (y === top + 1) c = '#8a5a35'
        else if (y < top + 3) c = rand(x * 3 + y) > 0.7 ? '#6e4426' : '#8a5a35'
        else c = rand(x * 13 + y) > 0.85 ? (rand(x + y) > 0.6 ? '#5fd7e6' : '#6b6b6b') : rand(x + y * 5) > 0.5 ? '#7a7a7a' : '#707070'
        out.push({ x, y, c })
      }
      // деревья
      if (rand(x * 31) > 0.9 && x > 2 && x < COLS - 3) {
        for (let t = 1; t <= 3; t++) out.push({ x, y: top - t, c: '#6b4a2b' })
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = 4; dy <= 5; dy++) out.push({ x: x + dx, y: top - dy, c: dy === 5 && dx !== 0 ? '#2f8f3a' : '#37a344' })
      }
    }
    return out
  }, [])

  return (
    <svg
      className="terrain"
      viewBox={`0 0 ${COLS} ${ROWS}`}
      preserveAspectRatio="xMidYMax slice"
      shapeRendering="crispEdges"
      aria-hidden
    >
      {cells.map((p, i) => (
        <rect key={i} x={p.x} y={p.y} width={1.02} height={1.02} fill={p.c} />
      ))}
    </svg>
  )
}
