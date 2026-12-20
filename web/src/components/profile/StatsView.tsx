import type { PlayerStats } from '../../lib/profile'
import { playtime } from '../../lib/profile'
import { formatDate } from '../../lib/format'

const num = (n: number) => Math.round(n).toLocaleString('ru-RU')
const dist = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('ru-RU', { maximumFractionDigits: m >= 100_000 ? 0 : 1 })} км` : `${num(m)} м`)

// Названия частых мобов и блоков. Остальные показываем по id.
const NAMES: Record<string, string> = {
  zombie: 'Зомби', skeleton: 'Скелет', creeper: 'Крипер', spider: 'Паук', cave_spider: 'Пещерный паук',
  enderman: 'Эндермен', witch: 'Ведьма', slime: 'Слизень', drowned: 'Утопленник', husk: 'Кадавр',
  stray: 'Зимогор', phantom: 'Фантом', blaze: 'Ифрит', ghast: 'Гаст', magma_cube: 'Магмовый куб',
  piglin: 'Пиглин', zombified_piglin: 'Зомбифицированный пиглин', hoglin: 'Хоглин', wither_skeleton: 'Скелет-иссушитель',
  pillager: 'Разбойник', vindicator: 'Поборник', guardian: 'Страж', silverfish: 'Чешуйница', cow: 'Корова',
  pig: 'Свинья', sheep: 'Овца', chicken: 'Курица', rabbit: 'Кролик', squid: 'Спрут', cod: 'Треска',
  stone: 'Камень', cobblestone: 'Булыжник', deepslate: 'Глубинный сланец', cobbled_deepslate: 'Колотый глубинный сланец',
  dirt: 'Земля', grass_block: 'Дёрн', sand: 'Песок', gravel: 'Гравий', netherrack: 'Незерак', oak_log: 'Дубовое бревно',
  oak_planks: 'Дубовые доски', spruce_planks: 'Еловые доски', birch_planks: 'Берёзовые доски', glass: 'Стекло',
  stone_bricks: 'Каменные кирпичи', bricks: 'Кирпичи', torch: 'Факел', andesite: 'Андезит', diorite: 'Диорит',
  granite: 'Гранит', tuff: 'Туф', obsidian: 'Обсидиан', white_concrete: 'Белый бетон', glowstone: 'Светокамень',
}
const mcName = (id: string | null) => {
  if (!id) return null
  const key = id.replace(/^minecraft:/, '')
  return NAMES[key] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

// с чем сравнить пройденное расстояние
const TRIPS: [number, string][] = [
  [42_195, 'пробежать марафон'],
  [180_000, 'съездить от Москвы до Тулы'],
  [700_000, 'доехать от Москвы до Петербурга'],
  [1_600_000, 'доехать от Москвы до Сочи'],
  [9_300_000, 'доехать от Москвы до Владивостока'],
  [40_075_000, 'обогнуть Землю'],
]
const times = (k: number) => {
  if (!Number.isInteger(k)) return 'раза'
  const d = k % 10
  return d >= 2 && d <= 4 && (k % 100 < 12 || k % 100 > 14) ? 'раза' : 'раз'
}
function trip(m: number) {
  let best: [number, string] | null = null
  for (const t of TRIPS) if (m >= t[0] * 0.9) best = t
  if (!best) return null
  const k = Math.round((m / best[0]) * 10) / 10
  return k >= 1.5 ? `как ${k.toLocaleString('ru-RU')} ${times(k)} ${best[1]}` : `как ${best[1]}`
}

type Row = [string, string]

function Group({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <div className="sgroup">
      <h3>{title}</h3>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function StatsView({ s }: { s: PlayerStats }) {
  const hours = s.playtime_minutes / 60
  const travel = s.walk_m + s.sprint_m + s.swim_m + s.elytra_m + s.boat_m + s.ride_m + s.minecart_m
  const facts: { icon: string; text: string }[] = []
  const t = trip(travel)
  if (travel > 0) facts.push({ icon: '🧭', text: `Всего в пути ${dist(travel)}${t ? ` — это ${t}` : ''}` })
  if (s.mob_kills > 0) facts.push({ icon: '⚔️', text: s.deaths > 0 ? `${num(s.mob_kills / s.deaths)} мобов на одну смерть` : 'Ни разу не умирал' })
  if (hours >= 1 && s.blocks_placed + s.blocks_mined > 0)
    facts.push({ icon: '⛏️', text: `${num((s.blocks_placed + s.blocks_mined) / hours)} блоков в час — ставит и ломает` })
  if (s.diamonds_mined > 0 && s.blocks_mined > 0) facts.push({ icon: '💎', text: `Один алмаз на ${num(s.blocks_mined / s.diamonds_mined)} сломанных блоков` })
  if (s.elytra_m > 0 && travel > 0 && s.elytra_m / travel > 0.3) facts.push({ icon: '🪽', text: `${Math.round((s.elytra_m / travel) * 100)}% пути — на элитрах` })
  const mob = mcName(s.top_mob)
  if (mob) facts.push({ icon: '🎯', text: `Чаще всего побеждает: ${mob}` })
  const block = mcName(s.top_block)
  if (block) facts.push({ icon: '🧱', text: `Любимый блок: ${block}` })

  return (
    <div className="stats">
      <div className="pstats">
        <div className="pstat">
          <b>{playtime(s.playtime_minutes)}</b>
          <span>Наиграно</span>
        </div>
        <div className="pstat">
          <b>{s.balance === null ? 'скрыт' : `${num(s.balance)} АР`}</b>
          <span>Баланс</span>
        </div>
        <div className="pstat">
          <b>{num(s.advancements)}</b>
          <span>Достижений</span>
        </div>
        <div className="pstat">
          <b>{playtime(s.longest_session_minutes)}</b>
          <span>Самая долгая игра подряд</span>
        </div>
      </div>

      {facts.length > 0 && (
        <div className="sfacts">
          {facts.map((f) => (
            <div key={f.text} className="sfact">
              <span aria-hidden>{f.icon}</span> {f.text}
            </div>
          ))}
        </div>
      )}

      <div className="sgroups">
        <Group
          title="Бой"
          rows={[
            ['Убито мобов', num(s.mob_kills)],
            ['Побед над игроками', num(s.player_kills)],
            ['Смертей', num(s.deaths)],
            ['Нанесено урона', `${num(s.damage_dealt)} ❤`],
            ['Получено урона', `${num(s.damage_taken)} ❤`],
            ['Отбито рейдов', num(s.raids_won)],
          ]}
        />
        <Group
          title="Стройка и шахта"
          rows={[
            ['Поставлено блоков', num(s.blocks_placed)],
            ['Сломано блоков', num(s.blocks_mined)],
            ['Добыто алмазов', num(s.diamonds_mined)],
            ['Древних обломков', num(s.debris_mined)],
            ['Скрафчено предметов', num(s.items_crafted)],
            ['Зачаровано', num(s.items_enchanted)],
          ]}
        />
        <Group
          title="Путешествия"
          rows={[
            ['Пешком', dist(s.walk_m + s.sprint_m)],
            ['На элитрах', dist(s.elytra_m)],
            ['Вплавь', dist(s.swim_m)],
            ['На лодке', dist(s.boat_m)],
            ['Верхом', dist(s.ride_m)],
            ['На вагонетке', dist(s.minecart_m)],
            ['Прыжков', num(s.jumps)],
          ]}
        />
        <Group
          title="Жизнь"
          rows={[
            ['Поймано рыбы', num(s.fish_caught)],
            ['Выведено животных', num(s.animals_bred)],
            ['Сделок с жителями', num(s.villager_trades)],
            ['Ночей проспано', num(s.times_slept)],
            ['Съедено еды', num(s.food_eaten)],
            ...(s.first_join ? ([['Впервые на сервере', formatDate(s.first_join)]] as Row[]) : []),
          ]}
        />
      </div>
    </div>
  )
}
