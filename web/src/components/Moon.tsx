// Пиксельный полумесяц для ночного неба (12×12)
const ROWS = [
  '....####....',
  '..######....',
  '.#####......',
  '.####.......',
  '####........',
  '####........',
  '####........',
  '####........',
  '.####.......',
  '.#####......',
  '..######....',
  '....####....',
]
const SHADE = new Set(['0,4', '0,5', '0,6', '0,7', '1,8', '1,3', '2,9', '2,2'])

export function Moon() {
  return (
    <svg className="hero__moon" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden>
      {ROWS.flatMap((row, y) =>
        [...row].map((ch, x) =>
          ch === '#' ? (
            <rect key={`${x},${y}`} x={x} y={y} width={1.02} height={1.02} fill={SHADE.has(`${x},${y}`) ? '#f0d58a' : x + y < 9 ? '#fffbe6' : '#fff1bf'} />
          ) : null,
        ),
      )}
    </svg>
  )
}
