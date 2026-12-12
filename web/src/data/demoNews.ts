import type { NewsPost } from '../lib/types'

// Тестовые новости для демо-режима (когда Supabase ещё не подключён)
export const DEMO_NEWS: NewsPost[] = [
  {
    id: 'demo-1',
    title: 'Сайт сервера открыт!',
    body: 'Добро пожаловать на новый сайт DreamWorld. Здесь будут новости, банк, карта дорог Ада, мессенджер и статистика игроков. Следите за обновлениями!',
    tag: 'important',
    pinned: true,
    created_at: '2026-12-12T12:00:00Z',
    author: { nickname: 'Admin' },
  },
  {
    id: 'demo-2',
    title: 'Строим главный хаб в Аду',
    body: 'В субботу в 18:00 собираемся у спавна, чтобы проложить первые ветки адского метро. Берите кирки и побольше еды.',
    tag: 'event',
    pinned: false,
    created_at: '2026-12-10T15:00:00Z',
    author: { nickname: 'Admin' },
  },
  {
    id: 'demo-3',
    title: 'Обновление до 1.21',
    body: 'Сервер обновлён. Новые блоки и мобы уже доступны в незагруженных чанках.',
    tag: 'update',
    pinned: false,
    created_at: '2026-12-05T10:00:00Z',
    author: { nickname: 'Admin' },
  },
]
