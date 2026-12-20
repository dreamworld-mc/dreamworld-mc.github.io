-- DreamWorld — профили игроков: публичная страница /u/ник, оформление, приватность, уведомления
-- и статистика с сервера (её будет присылать плагин).

-- ---------- Оформление профиля (видно всем) ----------
alter table public.profiles
  add column if not exists cover text,                     -- 'preset:<имя>' или ссылка на загруженную картинку
  add column if not exists accent text,                    -- цвет профиля из палитры
  add column if not exists status_text text,               -- «строю мост в Незере»
  add column if not exists city text,
  add column if not exists clan text,
  add column if not exists badges text[] not null default '{}';  -- значки: выдаёт администрация

do $$ begin
  alter table public.profiles add constraint profiles_card check (
    char_length(coalesce(status_text, '')) <= 80 and char_length(coalesce(city, '')) <= 32
    and char_length(coalesce(clan, '')) <= 32 and char_length(coalesce(cover, '')) <= 300
    and (accent is null or accent in ('yellow', 'red', 'orange', 'green', 'cyan', 'blue', 'violet', 'pink', 'white')));
exception when duplicate_object then null; end $$;

-- ---------- Личные настройки (видит только сам игрок) ----------
create table if not exists public.profile_private (
  id         uuid primary key references public.profiles (id) on delete cascade,
  links      jsonb not null default '{}'::jsonb,   -- discord, telegram, youtube, twitch
  privacy    jsonb not null default '{}'::jsonb,   -- кому видны ссылки, статистика, баланс; кто может писать
  notify     jsonb not null default '{}'::jsonb,   -- какие уведомления присылать в Telegram
  updated_at timestamptz not null default now()
);
alter table public.profile_private enable row level security;
drop policy if exists "own settings" on public.profile_private;
create policy "own settings" on public.profile_private for select using (id = auth.uid());

-- Discord раньше лежал прямо в профиле и был виден всем — переносим в ссылки
insert into public.profile_private (id, links)
select id, jsonb_build_object('discord', discord) from public.profiles where discord is not null
on conflict (id) do update set links = public.profile_private.links || excluded.links;
update public.profiles set discord = null where discord is not null;

-- значения по умолчанию
create or replace function private.privacy_of(p_id uuid, p_key text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select privacy ->> p_key from public.profile_private where id = p_id),
                  case p_key when 'links' then 'all' when 'stats' then 'all' when 'balance' then 'players' else 'players' end);
$$;

create or replace function private.wants(p_id uuid, p_key text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select (notify ->> p_key)::boolean from public.profile_private where id = p_id), true);
$$;

-- ---------- Статистика с сервера (пишет плагин через service_role) ----------
create table if not exists public.player_stats (
  profile_id       uuid primary key references public.profiles (id) on delete cascade,
  online           boolean not null default false,
  last_seen        timestamptz,
  playtime_minutes integer not null default 0,
  balance          bigint not null default 0,      -- АР
  deaths           integer not null default 0,
  mob_kills        integer not null default 0,
  blocks_placed    bigint not null default 0,
  blocks_mined     bigint not null default 0,
  updated_at       timestamptz not null default now()
);
alter table public.player_stats enable row level security;   -- читается только через player_profile

-- ---------- Сохранение ----------
create or replace function public.save_profile(p jsonb)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  v_cover text := nullif(trim(p ->> 'cover'), '');
  l jsonb := coalesce(p -> 'links', '{}'::jsonb);
  tg text := nullif(regexp_replace(trim(coalesce(l ->> 'telegram', '')), '^(https?://)?(t\.me/)?@?', ''), '');
  yt text := nullif(trim(coalesce(l ->> 'youtube', '')), '');
  tw text := nullif(regexp_replace(trim(coalesce(l ->> 'twitch', '')), '^(https?://)?(www\.)?twitch\.tv/', ''), '');
  dc text := nullif(trim(coalesce(l ->> 'discord', '')), '');
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  if v_cover is not null and v_cover !~ '^preset:[a-z0-9-]{1,20}$'
     and v_cover not like 'https://vbiqlefveihyqesfctrk.supabase.co/storage/v1/object/public/attachments/%' then
    raise exception 'bad cover';
  end if;
  if tg is not null and tg !~ '^[A-Za-z0-9_]{4,32}$' then raise exception 'bad telegram'; end if;
  if tw is not null and tw !~ '^[A-Za-z0-9_]{3,25}$' then raise exception 'bad twitch'; end if;
  if yt is not null and yt !~ '^(@[A-Za-z0-9_.-]{3,30}|https://(www\.|m\.)?youtube\.com/[^\s<>"]{2,80})$' then raise exception 'bad youtube'; end if;
  if dc is not null and char_length(dc) > 40 then raise exception 'bad discord'; end if;

  update public.profiles
     set bio = nullif(left(trim(coalesce(p ->> 'bio', '')), 500), ''),
         status_text = nullif(left(trim(coalesce(p ->> 'status_text', '')), 80), ''),
         city = nullif(left(trim(coalesce(p ->> 'city', '')), 32), ''),
         clan = nullif(left(trim(coalesce(p ->> 'clan', '')), 32), ''),
         accent = nullif(p ->> 'accent', ''),
         cover = v_cover
   where id = auth.uid();

  insert into public.profile_private (id, links, updated_at)
  values (auth.uid(), jsonb_strip_nulls(jsonb_build_object('discord', dc, 'telegram', tg, 'youtube', yt, 'twitch', tw)), now())
  on conflict (id) do update set links = excluded.links, updated_at = now();
end;
$$;
grant execute on function public.save_profile(jsonb) to authenticated;

create or replace function public.save_settings(p_privacy jsonb, p_notify jsonb)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  k text;
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  for k in select jsonb_object_keys(coalesce(p_privacy, '{}'::jsonb)) loop
    if k not in ('links', 'stats', 'balance', 'dm') or p_privacy ->> k not in ('all', 'players', 'nobody') then
      raise exception 'bad setting';
    end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_notify, '{}'::jsonb)) loop
    if k not in ('ads', 'comments') or jsonb_typeof(p_notify -> k) <> 'boolean' then raise exception 'bad setting'; end if;
  end loop;
  insert into public.profile_private (id, privacy, notify, updated_at)
  values (auth.uid(), coalesce(p_privacy, '{}'::jsonb), coalesce(p_notify, '{}'::jsonb), now())
  on conflict (id) do update
    set privacy = public.profile_private.privacy || coalesce(p_privacy, '{}'::jsonb),
        notify = public.profile_private.notify || coalesce(p_notify, '{}'::jsonb),
        updated_at = now();
end;
$$;
grant execute on function public.save_settings(jsonb, jsonb) to authenticated;

-- значки выдаёт администрация
create or replace function public.admin_set_badges(p_id uuid, p_badges text[])
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if exists (select 1 from unnest(coalesce(p_badges, '{}')) b
             where b not in ('founder', 'builder', 'redstone', 'trader', 'explorer', 'artist', 'helper', 'mayor', 'veteran')) then
    raise exception 'bad badge';
  end if;
  update public.profiles set badges = coalesce(p_badges, '{}') where id = p_id;
end;
$$;
grant execute on function public.admin_set_badges(uuid, text[]) to authenticated;

-- ---------- Публичная страница игрока ----------
create or replace function public.player_profile(p_nick text)
returns jsonb
language plpgsql
stable
security definer set search_path = public, private
as $$
declare
  p public.profiles;
  me uuid := auth.uid();
  viewer_player boolean := private.me_active();
  self boolean;
  pv public.profile_private;
  s public.player_stats;
  joined timestamptz;
begin
  select * into p from public.profiles where lower(nickname) = lower(trim(p_nick));
  if p.id is null then return null; end if;
  self := me = p.id;
  -- заявки на рассмотрении и отклонённые видят только сам игрок и администрация
  if p.status in ('pending', 'rejected') and not self and not public.is_staff() then return null; end if;
  select * into pv from public.profile_private where id = p.id;
  select * into s from public.player_stats where profile_id = p.id;
  select reviewed_at into joined from public.applications where profile_id = p.id and status = 'approved'
   order by reviewed_at desc nulls last limit 1;

  return jsonb_build_object(
    'id', p.id, 'nickname', p.nickname, 'role', p.role, 'status', p.status,
    'bio', p.bio, 'status_text', p.status_text, 'city', p.city, 'clan', p.clan,
    'cover', p.cover, 'accent', p.accent, 'badges', to_jsonb(p.badges),
    'created_at', p.created_at, 'joined_at', joined, 'linked', p.minecraft_uuid is not null,
    'is_me', coalesce(self, false),
    'links', case when private.can_see(private.privacy_of(p.id, 'links'), self, viewer_player)
                  then coalesce(pv.links, '{}'::jsonb) end,
    'stats', case when s.profile_id is not null and private.can_see(private.privacy_of(p.id, 'stats'), self, viewer_player)
                  then jsonb_build_object(
                    'online', s.online, 'last_seen', s.last_seen, 'playtime_minutes', s.playtime_minutes,
                    'deaths', s.deaths, 'mob_kills', s.mob_kills, 'blocks_placed', s.blocks_placed,
                    'blocks_mined', s.blocks_mined, 'updated_at', s.updated_at,
                    'balance', case when private.can_see(private.privacy_of(p.id, 'balance'), self, viewer_player)
                                    then s.balance end) end,
    'counts', jsonb_build_object(
      'ads', (select count(*) from public.posts where author_id = p.id and kind = 'ad' and status = 'published'),
      'comments', (select count(*) from public.post_comments where author_id = p.id)),
    'ads', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'body', left(x.body, 220), 'media', x.media[1],
                                                         'published_at', x.published_at) order by x.published_at desc)
                       from (select * from public.posts where author_id = p.id and kind = 'ad' and status = 'published'
                              order by published_at desc limit 3) x), '[]'::jsonb)
  );
end;
$$;
grant execute on function public.player_profile(text) to anon, authenticated;

create or replace function private.can_see(level text, self boolean, viewer_player boolean)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(self, false) or public.is_staff() or level = 'all' or (level = 'players' and viewer_player);
$$;

-- ---------- Аккаунт ----------
-- удалить свой аккаунт целиком (профиль, заявка, комментарии уходят вместе с ним)
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer set search_path = public, auth
as $$
begin
  if auth.uid() is null then raise exception 'forbidden'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
     and (select count(*) from public.profiles where role = 'admin') = 1 then
    raise exception 'last admin';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- Уведомления: объявление проверено, новый комментарий к объявлению ----------
create or replace function public.moderate_post(p_id uuid, p_approve boolean, p_reason text default null, p_body text default null)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  p public.posts;
  chat bigint;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  select * into p from public.posts where id = p_id;
  if p.id is null or p.status <> 'pending' then raise exception 'not pending'; end if;

  update public.posts
     set status = case when p_approve then 'published' else 'rejected' end,
         body = coalesce(nullif(trim(p_body), ''), body),
         published_at = case when p_approve then now() end,
         reject_reason = case when p_approve then null else nullif(trim(p_reason), '') end
   where id = p_id;

  select chat_id into chat from public.telegram_links
   where profile_id = p.author_id and private.wants(p.author_id, 'ads');
  if p_approve then
    perform private.tg_send(chat, '📢 <b>Твоё объявление опубликовано!</b>', 'Открыть ленту',
                            'https://dreamworld-mc.github.io/news?post=' || p_id);
  else
    perform private.tg_send(chat,
      format(E'📢 <b>Объявление не прошло проверку.</b>%s\n\nЕго можно исправить и отправить снова.',
             case when nullif(trim(p_reason), '') is not null then E'\n\n💬 ' || private.tg_esc(trim(p_reason)) else '' end),
      'Исправить', 'https://dreamworld-mc.github.io/app?review=1');
  end if;
end;
$$;
grant execute on function public.moderate_post(uuid, boolean, text, text) to authenticated;

create or replace function private.notify_ad_comment()
returns trigger
language plpgsql
security definer set search_path = public, private
as $$
declare
  p public.posts;
  chat bigint;
  who text;
begin
  select * into p from public.posts where id = new.post_id;
  if p.kind <> 'ad' or p.author_id is null or p.author_id = new.author_id then return new; end if;
  if not private.wants(p.author_id, 'comments') then return new; end if;
  select chat_id into chat from public.telegram_links where profile_id = p.author_id;
  if chat is null then return new; end if;
  who := coalesce((select nickname from public.profiles where id = new.author_id), new.tg_name, 'Игрок');
  perform private.tg_send(chat,
    format(E'💬 <b>%s</b> прокомментировал(а) твоё объявление:\n\n%s', private.tg_esc(who), private.tg_esc(left(new.body, 500))),
    'Открыть', 'https://dreamworld-mc.github.io/news?post=' || p.id);
  return new;
end;
$$;
drop trigger if exists post_comments_notify on public.post_comments;
create trigger post_comments_notify after insert on public.post_comments
  for each row execute function private.notify_ad_comment();
