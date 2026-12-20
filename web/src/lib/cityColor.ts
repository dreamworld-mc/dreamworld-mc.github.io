// Цвет города на карте — постоянный, зависит от названия
const COLORS = ['#ffd23f', '#ff8a3d', '#ff5a4f', '#ff86c8', '#a98bff', '#4fa3ff', '#2fe0d0', '#5fd35f', '#b6ef4a', '#e6c36a']

export function cityColor(name: string) {
  let h = 0
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COLORS[h % COLORS.length]
}
