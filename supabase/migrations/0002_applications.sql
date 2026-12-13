-- =====================================================================
-- DreamWorld — заявки, админ-панель и уведомления в Discord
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

-- ---------- Заявки ----------
create table if not exists public.applications (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null unique references public.profiles (id) on delete cascade,
  plans           text not null check (char_length(plans) between 10 and 2000),
  about           text not null check (char_length(about) between 10 and 2000),
  screenshots     text[] not null default '{}',
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_comment  text,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists applications_status on public.applications (status, updated_at desc);

alter table public.applications enable row level security;

-- Свою заявку видит автор, все — админ. Изменения только через функции ниже.
drop policy if exists "own or admin can read" on public.applications;
create policy "own or admin can read" on public.applications
  for select using (profile_id = auth.uid() or public.is_admin());

-- Отправить или обновить свою заявку (после отклонения — отправить снова)
create or replace function public.submit_application(p_plans text, p_about text, p_screenshots text[] default '{}')
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  st text;
begin
  select status into st from public.profiles where id = auth.uid();
  if st is null then raise exception 'not signed in'; end if;
  if st in ('approved', 'banned') then raise exception 'application is closed'; end if;

  insert into public.applications (profile_id, plans, about, screenshots)
  values (auth.uid(), p_plans, p_about, coalesce(p_screenshots[1:3], '{}'))
  on conflict (profile_id) do update
    set plans = excluded.plans,
        about = excluded.about,
        screenshots = excluded.screenshots,
        status = 'pending',
        review_comment = null,
        reviewed_at = null,
        updated_at = now();

  update public.profiles set status = 'pending' where id = auth.uid();
end;
$$;
grant execute on function public.submit_application(text, text, text[]) to authenticated;

-- Решение по заявке (только админ)
create or replace function public.review_application(p_id uuid, p_approve boolean, p_comment text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  pid uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.applications
     set status = case when p_approve then 'approved' else 'rejected' end,
         review_comment = nullif(trim(p_comment), ''),
         reviewed_at = now()
   where id = p_id
   returning profile_id into pid;
  update public.profiles
     set status = case when p_approve then 'approved' else 'rejected' end
   where id = pid and status <> 'banned';
end;
$$;
grant execute on function public.review_application(uuid, boolean, text) to authenticated;

-- Роль и статус игрока (только админ, себя изменить нельзя — чтобы не потерять доступ)
create or replace function public.admin_update_player(p_id uuid, p_role text default null, p_status text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_id = auth.uid() then raise exception 'cannot change yourself'; end if;
  update public.profiles
     set role = coalesce(p_role, role),
         status = coalesce(p_status, status)
   where id = p_id;
end;
$$;
grant execute on function public.admin_update_player(uuid, text, text) to authenticated;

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

create or replace function private.on_application_pending()
returns trigger
language plpgsql
security definer set search_path = public, private
as $$
declare
  nick text;
  shots jsonb := '[]'::jsonb;
begin
  if new.status <> 'pending' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'pending' and old.updated_at = new.updated_at then return new; end if;

  select nickname into nick from public.profiles where id = new.profile_id;

  perform private.notify_discord(jsonb_build_object(
    'username', 'DreamWorld',
    'embeds', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'title', case when tg_op = 'INSERT' then '📩 Новая заявка' else '🔁 Заявка отправлена повторно' end,
      'url', 'https://dreamworld-mc.github.io/app/admin',
      'color', 16765503,
      'thumbnail', jsonb_build_object('url', 'https://mc-heads.net/avatar/' || nick || '/64'),
      'fields', jsonb_build_array(
        jsonb_build_object('name', 'Ник', 'value', nick),
        jsonb_build_object('name', 'Откуда узнал и планы', 'value', left(new.plans, 1000)),
        jsonb_build_object('name', 'О себе', 'value', left(new.about, 1000)),
        jsonb_build_object('name', 'Скриншоты', 'value', coalesce(array_length(new.screenshots, 1), 0)::text)
      ),
      'image', case when array_length(new.screenshots, 1) > 0 then jsonb_build_object('url', new.screenshots[1]) else null end,
      'footer', jsonb_build_object('text', 'Открой админ-панель на сайте, чтобы принять или отклонить')
    )))
  ));
  return new;
end;
$$;

drop trigger if exists applications_notify on public.applications;
create trigger applications_notify
  after insert or update on public.applications
  for each row execute function private.on_application_pending();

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

-- ---------- Скриншоты построек ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Загружать можно только в свою папку: screenshots/<id пользователя>/...
drop policy if exists "upload own screenshots" on storage.objects;
create policy "upload own screenshots" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
