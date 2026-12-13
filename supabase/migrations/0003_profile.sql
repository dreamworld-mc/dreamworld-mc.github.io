-- =====================================================================
-- DreamWorld — редактор профиля и смена ника
-- Выполнять ПОСЛЕ 0002: SQL Editor → New query → вставить → Run
-- =====================================================================

alter table public.profiles add column if not exists bio text check (char_length(bio) <= 500);
alter table public.profiles add column if not exists discord text check (char_length(discord) <= 40);
alter table public.profiles add column if not exists nickname_changed_at timestamptz;

-- Вход по нику: находим служебную почту аккаунта.
-- Почта собирается из ника при регистрации и после смены ника остаётся прежней,
-- поэтому вход ищет её по текущему нику.
create or replace function public.login_email(nick text)
returns text
language sql
stable
security definer set search_path = public, auth
as $$
  select u.email from auth.users u
  join public.profiles p on p.id = u.id
  where lower(p.nickname) = lower(trim(nick));
$$;
grant execute on function public.login_email(text) to anon, authenticated;

-- О себе и Discord
create or replace function public.update_profile(p_bio text, p_discord text)
returns void
language sql
security definer set search_path = public
as $$
  update public.profiles
     set bio = nullif(trim(p_bio), ''),
         discord = nullif(trim(p_discord), '')
   where id = auth.uid();
$$;
grant execute on function public.update_profile(text, text) to authenticated;

-- Общая часть смены ника (проверки формата и занятости)
create or replace function private.rename(p_id uuid, p_nick text)
returns text
language plpgsql
security definer set search_path = public, private
as $$
declare
  old text;
  nick text := trim(p_nick);
begin
  if nick !~ '^[A-Za-z0-9_]{3,16}$' then raise exception 'bad nickname'; end if;
  if exists (select 1 from public.profiles where lower(nickname) = lower(nick) and id <> p_id) then
    raise exception 'nickname taken';
  end if;
  select nickname into old from public.profiles where id = p_id;
  if old is null then raise exception 'not found'; end if;
  update public.profiles set nickname = nick, nickname_changed_at = now() where id = p_id;
  return old;
end;
$$;

-- Игрок меняет свой ник.
--  • пока заявка не одобрена — сколько угодно (например, ошибся при вводе);
--  • после одобрения — раз в 30 дней, админ получает уведомление, чтобы обновить вайтлист;
--  • после привязки к игре ник берётся из игры, сменить его на сайте нельзя.
create or replace function public.change_nickname(p_nick text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  me public.profiles;
  old text;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null then raise exception 'not signed in'; end if;
  if me.status = 'banned' then raise exception 'banned'; end if;
  if me.minecraft_uuid is not null then raise exception 'linked to game'; end if;
  if me.status = 'approved' and me.role <> 'admin'
     and me.nickname_changed_at > now() - interval '30 days' then
    raise exception 'too often';
  end if;

  old := private.rename(auth.uid(), p_nick);

  if me.status = 'approved' then
    perform private.notify_discord(jsonb_build_object(
      'username', 'DreamWorld',
      'content', format(E'✏️ Игрок **%s** сменил ник на **%s**. Обнови белый список:\n`/whitelist remove %s`\n`/whitelist add %s`',
                        old, trim(p_nick), old, trim(p_nick))
    ));
  end if;
end;
$$;
grant execute on function public.change_nickname(text) to authenticated;

-- Админ меняет ник любому игроку (без ограничений)
create or replace function public.admin_rename(p_id uuid, p_nick text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  perform private.rename(p_id, p_nick);
end;
$$;
grant execute on function public.admin_rename(uuid, text) to authenticated;
