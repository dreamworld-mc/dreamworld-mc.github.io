// Основные настройки сайта. Поменяй значения под свой сервер.
export const SITE = {
  name: 'DreamWorld',
  tagline: 'Твой второй дом!',
  description:
    'Небольшой дружный сервер, где строят города, торгуют, прокладывают дороги в Аду и вместе пишут историю мира.',
  // Адрес сервера, который игроки копируют на главной
  serverIp: 'play.dreamworld.ru',
  version: 'Java 1.21',
  links: {
    discord: 'https://discord.gg/xuc9dnG6m9',
    telegram: 'https://t.me/DreamWorldNews',
  },
  // Сборка (модпак). Пока url пустой — кнопка показывает «Скоро».
  modpack: {
    url: '',
    label: 'Скачать сборку',
    note: 'Готовая сборка с модами и настройками сервера',
  },
  // Скриншоты для главной: положи файлы в web/public/screens/ и перечисли здесь,
  // например { src: 'screens/spawn.jpg', caption: 'Спавн' }. Пусто — блок скрыт.
  screenshots: [] as { src: string; caption?: string }[],
} as const
