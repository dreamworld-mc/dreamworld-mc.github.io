# DreamWorld — сайт Minecraft-сервера

Сайт сервера с новостями, правилами, профилями игроков и привязкой к игровому аккаунту.
В планах: банк, карта дорог в Аду (как метро), мессенджер, статистика и плагин для Paper.

## Структура

```
web/        — сайт (Vite + React + TypeScript)
supabase/   — схема базы данных (SQL-миграции)
plugin/     — (позже) плагин для Paper/Purpur
```

## Запуск локально

Нужен [Node.js](https://nodejs.org) 20+.

```bash
cd web
npm install
npm run dev
```

Откроется `http://localhost:5173`. Без настроек сайт работает в **демо-режиме**: видно все страницы
и тестовые новости, но вход и регистрация отключены.

## Подключение базы данных (Supabase)

1. Зарегистрируйся на [supabase.com](https://supabase.com) и создай проект (бесплатный тариф).
2. Открой **SQL Editor → New query**, вставь содержимое `supabase/migrations/0001_init.sql` и нажми **Run**.
3. В **Project Settings → API** скопируй `Project URL` и `anon public` ключ.
4. Создай файл `web/.env.local` (по образцу `web/.env.example`):
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
5. Перезапусти `npm run dev`.

**Сделать себя админом** (чтобы публиковать новости): зарегистрируйся на сайте, затем в SQL Editor:

```sql
update profiles set role = 'admin' where nickname = 'ТвойНик';
```

> Ключ `service_role` никогда не вставляй в сайт — он будет нужен только плагину на сервере.

## Настройки сервера

Название, адрес, версию и ссылки на соцсети меняй в `web/src/config.ts`.
Правила — в `web/src/data/rules.ts`.

## Публикация

Сайт публикуется автоматически на GitHub Pages (https://dreamworld-mc.github.io) при каждом push в `main`.
Также его можно разместить на Vercel или Netlify:
укажи папку `web`, команду сборки `npm run build`, папку результата `dist`
и добавь переменные `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY`.
