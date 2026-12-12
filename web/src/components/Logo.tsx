// Пиксельный логотип: полумесяц над травяным блоком (16×16)
const PIXELS: [number, number, number, number, string][] = [
  // полумесяц
  [6, 1, 4, 1, '#ffe9a8'],
  [4, 2, 3, 1, '#ffe9a8'],
  [3, 3, 2, 2, '#ffe9a8'],
  [3, 5, 2, 1, '#f5cf6b'],
  [4, 6, 3, 1, '#f5cf6b'],
  [6, 7, 4, 1, '#e0b04a'],
  // звёзды
  [12, 2, 1, 1, '#c9b6ff'],
  [10, 4, 1, 1, '#ffffff'],
  // блок травы
  [1, 9, 14, 2, '#5bd35b'],
  [1, 11, 14, 1, '#3fa83f'],
  [1, 12, 14, 3, '#8a5a35'],
  [3, 11, 1, 2, '#3fa83f'],
  [8, 11, 2, 1, '#5bd35b'],
  [12, 11, 1, 2, '#3fa83f'],
  [4, 13, 1, 1, '#6e4426'],
  [10, 12, 1, 1, '#6e4426'],
  [6, 14, 2, 1, '#6e4426'],
]

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
      {PIXELS.map(([x, y, w, h, c], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={c} />
      ))}
    </svg>
  )
}
