-- =====================================================================
-- DreamWorld — заявки, переписка с администрацией, админ-панель,
-- уведомления в Discord
-- Выполнять ПОСЛЕ 0001_init.sql: SQL Editor → New query → вставить → Run
-- =====================================================================

-- Расширение для HTTP-запросов из базы (уведомления в Discord)
create extension if not exists pg_net with schema extensions;

-- ---------- Статус игрока ----------
-- pending  — заявка на рассмотрении
-- approved — принят, кабинет открыт
-- rejected — заявка отклонена (можно исправить и отправить снова)
-- banned   — доступ закрыт
alter table public.profiles
  add column if not exists status text not null default 'pending'
  check (status in ('pending', 'approved', 'rejected', 'banned'));

-- Причина блокировки — её видит заблокированный игрок
alter table public.profiles add column if not exists ban_reason text;

-- Ник администратора: получает роль admin и статус approved сразу при регистрации
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  nick text := new.raw_user_meta_data ->> 'nickname';
  is_owner boolean := lower(nick) = 'mrgr1zzx';
begin
  insert into public.profiles (id, nickname, role, status)
  values (
    new.id,
    nick,
    case when is_owner then 'admin' else 'player' end,
    case when is_owner then 'approved' else 'pending' end
  );
  return new;
end;
$$;

-- Только админ (модераторы пока не нужны)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------- Закрытые настройки (видны только через функции) ----------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.settings (
  key   text primary key,
  value text not null
);

-- ---------- Уведомление в Discord ----------
create or replace function private.notify_discord(p_payload jsonb)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  hook text;
begin
  select value into hook from private.settings where key = 'discord_webhook';
  if hook is null then return; end if;
  perform net.http_post(url := hook, body := p_payload, headers := '{"Content-Type": "application/json"}'::jsonb);
exception when others then
  -- уведомление не должно ломать отправку заявки
  raise warning 'discord notify failed: %', sqlerrm;
end;
$$;

-- Карточка для Discord: заголовок, ник и поля
create or replace function private.discord_card(p_title text, p_nick text, p_fields jsonb, p_image text default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'username', 'DreamWorld',
    'embeds', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'title', p_title,
      'url', 'https://dreamworld-mc.github.io/app/admin',
      'color', 16765503,
      'thumbnail', jsonb_build_object('url', 'https://mc-heads.net/avatar/' || p_nick || '/64'),
      'fields', jsonb_build_array(jsonb_build_object('name', 'Ник', 'value', p_nick)) || p_fields,
      'image', case when p_image is not null then jsonb_build_object('url', p_image) end,
      'footer', jsonb_build_object('text', 'Ответить, одобрить или отклонить — в админ-панели на сайте')
    )))
  );
$$;

-- ---------- Заявки ----------
-- pending  — ждёт решения администрации
-- question — администрация задала вопрос, ждём ответа игрока
-- approved / rejected — решение принято
create table if not exists public.applications (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null unique references public.profiles (id) on delete cascade,
  plans           text not null check (char_length(plans) between 10 and 4000),
  about           text not null check (char_length(about) between 10 and 4000),
  attachments     text[] not null default '{}',  -- ссылки на скриншоты и видео (до 10)
  status          text not null default 'pending' check (status in ('pending', 'question', 'approved', 'rejected')),
  reviewed_at     timestamptz,
  player_seen_at  timestamptz not null default now(),  -- когда игрок последний раз открывал переписку
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists applications_status on public.applications (status, updated_at desc);

alter table public.applications enable row level security;

-- Свою заявку видит автор, все — админ. Изменения только через функции ниже.
drop policy if exists "own or admin can read" on public.applications;
create policy "own or admin can read" on public.applications
  for select using (profile_id = auth.uid() or public.is_admin());

-- ---------- Переписка по заявке ----------
create table if not exists public.application_messages (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references public.applications (id) on delete cascade,
  author_id       uuid references public.profiles (id) on delete set null,
  from_admin      boolean not null,
  body            text not null check (char_length(body) between 1 and 4000),
  created_at      timestamptz not null default now()
);
create index if not exists application_messages_app on public.application_messages (application_id, created_at);

alter table public.application_messages enable row level security;

drop policy if exists "participants can read" on public.application_messages;
create policy "participants can read" on public.application_messages
  for select using (
    public.is_admin()
    or exists (select 1 from public.applications a where a.id = application_id and a.profile_id = auth.uid())
  );

-- Отправить или обновить свою заявку (после отклонения — отправить снова)
create or replace function public.submit_application(p_plans text, p_about text, p_attachments text[] default '{}')
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  st text;
  nick text;
  existed boolean;
begin
  select status, nickname into st, nick from public.profiles where id = auth.uid();
  if st is null then raise exception 'not signed in'; end if;
  if st in ('approved', 'banned') then raise exception 'application is closed'; end if;

  existed := exists (select 1 from public.applications where profile_id = auth.uid());

  insert into public.applications (profile_id, plans, about, attachments)
  values (auth.uid(), p_plans, p_about, coalesce(p_attachments[1:10], '{}'))
  on conflict (profile_id) do update
    set plans = excluded.plans,
        about = excluded.about,
        attachments = excluded.attachments,
        status = 'pending',
        reviewed_at = null,
        updated_at = now();

  update public.profiles set status = 'pending' where id = auth.uid();

  perform private.notify_discord(private.discord_card(
    case when existed then '✏️ Заявка изменена' else '📩 Новая заявка' end,
    nick,
    jsonb_build_array(
      jsonb_build_object('name', 'Откуда узнал и планы', 'value', left(p_plans, 1000)),
      jsonb_build_object('name', 'О себе', 'value', left(p_about, 1000)),
      jsonb_build_object('name', 'Вложения', 'value', coalesce(array_length(p_attachments, 1), 0)::text)
    ),
    (select u from unnest(p_attachments) u where u !~* '\.(mp4|webm|mov)$' limit 1)
  ));
end;
$$;
grant execute on function public.submit_application(text, text, text[]) to authenticated;

-- Админ задаёт вопрос по заявке
create or replace function public.ask_applicant(p_id uuid, p_body text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'empty message'; end if;
  insert into public.application_messages (application_id, author_id, from_admin, body)
  values (p_id, auth.uid(), true, trim(p_body));
  update public.applications set status = 'question', updated_at = now()
   where id = p_id and status in ('pending', 'question');
end;
$$;
grant execute on function public.ask_applicant(uuid, text) to authenticated;

-- Игрок отвечает администрации
create or replace function public.reply_application(p_body text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  app public.applications;
  nick text;
begin
  if coalesce(trim(p_body), '') = '' then raise exception 'empty message'; end if;
  select * into app from public.applications where profile_id = auth.uid();
  if app.id is null then raise exception 'no application'; end if;
  if app.status not in ('pending', 'question') then raise exception 'application is closed'; end if;

  insert into public.application_messages (application_id, author_id, from_admin, body)
  values (app.id, auth.uid(), false, trim(p_body));
  update public.applications set status = 'pending', updated_at = now(), player_seen_at = now() where id = app.id;

  select nickname into nick from public.profiles where id = auth.uid();
  perform private.notify_discord(private.discord_card(
    '💬 Игрок ответил на вопрос',
    nick,
    jsonb_build_array(jsonb_build_object('name', 'Ответ', 'value', left(trim(p_body), 1000)))
  ));
end;
$$;
grant execute on function public.reply_application(text) to authenticated;

-- Игрок открыл переписку — новые сообщения прочитаны
create or replace function public.mark_application_seen()
returns void
language sql
security definer set search_path = public
as $$
  update public.applications set player_seen_at = now() where profile_id = auth.uid();
$$;
grant execute on function public.mark_application_seen() to authenticated;

-- Решение по заявке (только админ). Сообщение — по желанию, попадёт в переписку.
create or replace function public.review_application(p_id uuid, p_approve boolean, p_message text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  app public.applications;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into app from public.applications where id = p_id;
  if app.id is null then raise exception 'not found'; end if;
  -- одобренную заявку не трогаем (для этого есть блокировка игрока);
  -- отклонённую можно одобрить, если передумал
  if app.status = 'approved' then raise exception 'already approved'; end if;
  if app.status = 'rejected' and not p_approve then raise exception 'already rejected'; end if;

  if coalesce(trim(p_message), '') <> '' then
    insert into public.application_messages (application_id, author_id, from_admin, body)
    values (p_id, auth.uid(), true, trim(p_message));
  end if;
  update public.applications
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_at = now(),
         updated_at = now()
   where id = p_id;
  update public.profiles
     set status = case when p_approve then 'approved' else 'rejected' end
   where id = app.profile_id and status <> 'banned';
end;
$$;
grant execute on function public.review_application(uuid, boolean, text) to authenticated;

-- Роль игрока: только для принятых игроков, себя изменить нельзя (чтобы не потерять доступ)
create or replace function public.admin_set_role(p_id uuid, p_role text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_id = auth.uid() then raise exception 'cannot change yourself'; end if;
  if p_role not in ('player', 'moderator', 'admin') then raise exception 'bad role'; end if;
  update public.profiles set role = p_role where id = p_id and status = 'approved';
  if not found then raise exception 'only approved players'; end if;
end;
$$;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

-- Блокировка: только принятых игроков (заявку на рассмотрении нужно отклонить, а не банить).
-- При блокировке роль сбрасывается до «игрока».
create or replace function public.admin_ban(p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_id = auth.uid() then raise exception 'cannot change yourself'; end if;
  update public.profiles
     set status = 'banned', role = 'player', ban_reason = nullif(trim(p_reason), '')
   where id = p_id and status = 'approved';
  if not found then raise exception 'only approved players'; end if;
end;
$$;
grant execute on function public.admin_ban(uuid, text) to authenticated;

create or replace function public.admin_unban(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.profiles set status = 'approved', ban_reason = null where id = p_id and status = 'banned';
  if not found then raise exception 'not banned'; end if;
end;
$$;
grant execute on function public.admin_unban(uuid) to authenticated;

-- Настройки: админ может записать значение и узнать, какие ключи заданы (сами значения не отдаются)
create or replace function public.admin_set_setting(p_key text, p_value text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_value is null or trim(p_value) = '' then
    delete from private.settings where key = p_key;
  else
    insert into private.settings (key, value) values (p_key, trim(p_value))
    on conflict (key) do update set value = excluded.value;
  end if;
end;
$$;
grant execute on function public.admin_set_setting(text, text) to authenticated;

create or replace function public.admin_settings()
returns table (key text, is_set boolean)
language sql
stable
security definer set search_path = public, private
as $$
  select k, exists (select 1 from private.settings s where s.key = k)
  from unnest(array['discord_webhook']) as k
  where public.is_admin();
$$;
grant execute on function public.admin_settings() to authenticated;

-- Тестовое уведомление из админ-панели
create or replace function public.admin_test_webhook()
returns void
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  perform private.notify_discord(jsonb_build_object(
    'username', 'DreamWorld',
    'content', '✅ Уведомления о заявках работают!'
  ));
end;
$$;
grant execute on function public.admin_test_webhook() to authenticated;

-- ---------- Скриншоты и видео к заявкам (до 50 МБ на файл) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do nothing;

-- Загружать можно только в свою папку: attachments/<id пользователя>/...
drop policy if exists "upload own attachments" on storage.objects;
create policy "upload own attachments" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
