-- =====================================================================
-- DreamWorld — базовая схема
-- Выполнить в Supabase: SQL Editor → New query → вставить → Run
-- =====================================================================

-- ---------- Профили игроков ----------
create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  nickname        text not null,
  role            text not null default 'player' check (role in ('player', 'moderator', 'admin')),
  minecraft_uuid  uuid unique,          -- заполняется плагином после /link
  linked_at       timestamptz,
  created_at      timestamptz not null default now(),
  constraint nickname_format check (nickname ~ '^[A-Za-z0-9_]{3,16}$')
);
create unique index if not exists profiles_nickname_lower on public.profiles (lower(nickname));

alter table public.profiles enable row level security;

-- Профили видны всем (ник, роль — публичная информация).
-- Изменять роль и привязку может только сервер (service_role) или админ через панель Supabase.
drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);

-- Автосоздание профиля при регистрации (ник берётся из метаданных signUp)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, new.raw_user_meta_data ->> 'nickname');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Проверка свободного ника до регистрации
create or replace function public.nickname_taken(nick text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where lower(nickname) = lower(nick));
$$;
grant execute on function public.nickname_taken(text) to anon, authenticated;

-- Вспомогательная: является ли текущий пользователь админом/модератором
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'moderator')
  );
$$;

-- ---------- Новости ----------
create table if not exists public.news (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null,
  tag         text not null default 'misc' check (tag in ('update', 'event', 'important', 'misc')),
  pinned      boolean not null default false,
  author_id   uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists news_created_at on public.news (created_at desc);

alter table public.news enable row level security;

drop policy if exists "news readable by all" on public.news;
create policy "news readable by all" on public.news for select using (true);

drop policy if exists "staff can insert news" on public.news;
create policy "staff can insert news" on public.news for insert
  with check (public.is_staff() and author_id = auth.uid());

drop policy if exists "staff can update news" on public.news;
create policy "staff can update news" on public.news for update using (public.is_staff());

drop policy if exists "staff can delete news" on public.news;
create policy "staff can delete news" on public.news for delete using (public.is_staff());

-- ---------- Коды привязки аккаунта к игре ----------
-- Сайт выдаёт код → игрок пишет /link КОД в игре → плагин вызывает consume_link_code
create table if not exists public.link_codes (
  code        text primary key,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '10 minutes'
);
alter table public.link_codes enable row level security;
-- Политик нет: таблица доступна только через функции ниже и service_role.

create or replace function public.create_link_code()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer set search_path = public
as $$
declare
  new_code text;
begin
  if auth.uid() is null then
    raise exception 'Нужно войти в аккаунт';
  end if;

  delete from public.link_codes lc where lc.profile_id = auth.uid() or lc.expires_at < now();

  -- 6 символов без похожих (0/O, 1/I)
  loop
    new_code := (
      select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      from generate_series(1, 6)
    );
    exit when not exists (select 1 from public.link_codes lc where lc.code = new_code);
  end loop;

  insert into public.link_codes (code, profile_id) values (new_code, auth.uid());
  return query select lc.code, lc.expires_at from public.link_codes lc where lc.code = new_code;
end;
$$;
grant execute on function public.create_link_code() to authenticated;

-- Вызывается ТОЛЬКО плагином сервера (ключ service_role).
-- Возвращает ник сайта, если привязка успешна; иначе ошибку.
create or replace function public.consume_link_code(p_code text, p_uuid uuid, p_name text)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_profile uuid;
  v_nick text;
begin
  select profile_id into v_profile from public.link_codes
  where code = upper(p_code) and expires_at > now();

  if v_profile is null then
    raise exception 'Код не найден или истёк';
  end if;

  select nickname into v_nick from public.profiles where id = v_profile;
  if lower(v_nick) <> lower(p_name) then
    raise exception 'Ник на сайте (%) не совпадает с ником в игре', v_nick;
  end if;

  if exists (select 1 from public.profiles where minecraft_uuid = p_uuid and id <> v_profile) then
    raise exception 'Этот игровой аккаунт уже привязан к другому профилю';
  end if;

  update public.profiles
     set minecraft_uuid = p_uuid, linked_at = now(), nickname = p_name
   where id = v_profile;
  delete from public.link_codes where profile_id = v_profile;
  return p_name;
end;
$$;
revoke execute on function public.consume_link_code(text, uuid, text) from public, anon, authenticated;
grant execute on function public.consume_link_code(text, uuid, text) to service_role;
