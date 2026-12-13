// Основные настройки сайта. Поменяй значения под свой сервер.
export const SITE = {
  name: 'DreamWorld',
  tagline: 'Твой второй дом!',
  description:
    'Небольшой дружный сервер, где строят города, торгуют, прокладывают дороги в Аду и вместе пишут историю мира.',
  // Адрес сервера, который игроки копируют на главной
  serverIp: 'play.dreamworld.ru',
  version: '26.2',
  loader: 'Fabric',
  links: {
    discord: 'https://discord.gg/xuc9dnG6m9',
    telegram: 'https://t.me/DreamWorldNews',
  },
  // Сборка (модпак). Если url пустой — кнопка показывает «Скоро».
  modpack: {
    url: 'https://modrinth.com/modpack/dreamworld',
    mirror: 'https://drive.google.com/drive/folders/1cgmWH6GWgOsSkNiaaANyo4UHl22B9mhN',
    label: 'Скачать сборку',
    note: 'Готовая сборка с модами и настройками сервера',
    // Версия сборки на Modrinth — обновляй при выходе новой
    packVersion: '6.0',
  },
  // Скриншоты для главной: положи файлы в web/public/screens/ и перечисли здесь,
  // например { src: 'screens/spawn.jpg', caption: 'Спавн' }. Пусто — блок скрыт.
  screenshots: [] as { src: string; caption?: string }[],
} as const
