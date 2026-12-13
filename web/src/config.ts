// Основные настройки сайта. Поменяй значения под свой сервер.
export const SITE = {
  name: 'DreamWorld',
  tagline: 'Твой второй дом!',
  description:
    'Приватный сервер с почти ванильным выживанием. Строй свой дом или целый город, торгуй с другими игроками и находи друзей в дружном комьюнити.',
  // Telegram-бот: уведомления о заявках и связь с администрацией
  telegramBot: 'Dreamworld_tickets_bot',
  // Контакт для вопросов
  contact: { label: '@mrgr1zz', url: 'https://t.me/mrgr1zz' },
  // Адрес сервера, который игроки копируют на главной
  serverIp: '185.9.145.96:30284',
  edition: 'Java Edition',
  version: '26.2',
  loader: 'Fabric',
  links: {
    discord: 'https://discord.gg/xuc9dnG6m9',
    telegram: 'https://t.me/DreamWorldNews',
  },
  // Сборка (модпак)
  modpack: {
    url: 'https://modrinth.com/modpack/dreamworld',
    mirror: 'https://drive.google.com/drive/folders/1cgmWH6GWgOsSkNiaaANyo4UHl22B9mhN',
    // Версия сборки на Modrinth — обновляй при выходе новой
    packVersion: '6.0',
  },
  /**
   * Требовать привязку аккаунта к игре (/link КОД) перед входом в кабинет.
   * Включим, когда сервер откроется и будет готов плагин.
   */
  requireLink: false,
  // Скриншоты для главной: положи файлы в web/public/screens/ и перечисли здесь,
  // например { src: 'screens/spawn.jpg', caption: 'Спавн' }. Пусто — блок скрыт.
  screenshots: [] as { src: string; caption?: string }[],
} as const
