-- =====================================================================
-- DreamWorld — лента новостей в стиле Telegram-канала
--  • новости пишут админы и модераторы — на сайте или прямо в канале @DreamWorldNews
--    (бот-администратор канала переносит посты на сайт вместе с фото и видео);
--  • объявления пишут игроки, они публикуются после проверки модератором
--    (модератор может поправить текст перед публикацией);
--  • реакции, комментарии, просмотры, закреплённый пост.
-- Выполнять ПОСЛЕ 0004: SQL Editor → New query → вставить → Run
-- =====================================================================

create table if not exists public.posts (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'news' check (kind in ('news', 'ad')),
  status        text not null default 'published' check (status in ('pending', 'published', 'rejected')),
  body          text not null default '' check (char_length(body) <= 4096),
  entities      jsonb,                                   -- форматирование текста из Telegram
  media         text[] not null default '{}' check (coalesce(array_length(media, 1), 0) <= 10),
  author_id     uuid references public.profiles (id) on delete set null,
  source        text not null default 'site' check (source in ('site', 'telegram')),
  tg_key        text unique,                             -- альбом или сообщение канала
  tg_ids        bigint[] not null default '{}',
  tg_url        text,
  pinned        boolean not null default false,
  views         integer not null default 0,
  reject_reason text,
  created_at    timestamptz not null default now(),
  published_at  timestamptz,
  edited_at     timestamptz
);
create index if not exists posts_feed on public.posts (status, published_at desc);
create index if not exists posts_author on public.posts (author_id);

alter table public.posts enable row level security;
drop policy if exists "published posts readable" on public.posts;
create policy "published posts readable" on public.posts for select
  using (status = 'published' or author_id = auth.uid() or public.is_staff());

-- Реакции: одна на игрока, как в Telegram
create table if not exists public.post_reactions (
  post_id     uuid not null references public.posts (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  emoji       text not null,
  created_at  timestamptz not null default now(),
  primary key (post_id, profile_id)
);
alter table public.post_reactions enable row level security;

create table if not exists public.post_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists post_comments_post on public.post_comments (post_id, created_at);
alter table public.post_comments enable row level security;

-- Старые новости (таблица news из 0001) переносим в ленту
insert into public.posts (kind, status, body, author_id, pinned, created_at, published_at, tg_key)
select 'news', 'published', left(n.title || E'\n\n' || n.body, 4096), n.author_id, n.pinned, n.created_at, n.created_at,
       'news:' || n.id
  from public.news n
on conflict (tg_key) do nothing;

-- ---------- Помощники ----------

create or replace function private.me_active()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'approved');
$$;

create or replace function private.post_json(p public.posts)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'kind', p.kind, 'status', p.status, 'body', p.body, 'entities', p.entities,
    'media', to_jsonb(p.media), 'source', p.source, 'tg_url', p.tg_url, 'pinned', p.pinned,
    'views', p.views, 'created_at', p.created_at, 'published_at', p.published_at, 'edited_at', p.edited_at,
    'reject_reason', case when p.author_id = auth.uid() or public.is_staff() then p.reject_reason end,
    'author', (select jsonb_build_object('id', a.id, 'nickname', a.nickname, 'role', a.role)
                 from public.profiles a where a.id = p.author_id),
    'reactions', coalesce((select jsonb_agg(jsonb_build_object('emoji', r.emoji, 'count', r.n) order by r.n desc, r.emoji)
                             from (select emoji, count(*) n from public.post_reactions
                                    where post_id = p.id group by emoji) r), '[]'::jsonb),
    'my_reaction', (select emoji from public.post_reactions where post_id = p.id and profile_id = auth.uid()),
    'comments', (select count(*) from public.post_comments where post_id = p.id)
  );
$$;

-- ---------- Чтение ----------

-- Лента: p_filter = all | news | ad | review (на проверке: для модераторов — все, для игрока — свои)
create or replace function public.feed(p_filter text default 'all', p_before timestamptz default null, p_limit int default 15)
returns jsonb
language plpgsql
stable
security definer set search_path = public, private
as $$
declare
  posts jsonb;
  pinned jsonb;
begin
  if p_filter = 'review' then
    select coalesce(jsonb_agg(private.post_json(p) order by p.created_at desc), '[]'::jsonb) into posts
      from public.posts p
     where p.status in ('pending', 'rejected')
       and (p.author_id = auth.uid() or (public.is_staff() and p.status = 'pending'));
    return jsonb_build_object('posts', posts, 'pinned', null);
  end if;

  select coalesce(jsonb_agg(private.post_json(x) order by x.published_at desc), '[]'::jsonb) into posts
    from (select * from public.posts p
           where p.status = 'published'
             and (p_filter = 'all' or p.kind = p_filter)
             and (p_before is null or p.published_at < p_before)
           order by p.published_at desc
           limit least(greatest(p_limit, 1), 50)) x;

  if p_before is null then
    select private.post_json(p) into pinned from public.posts p
     where p.pinned and p.status = 'published' order by p.published_at desc limit 1;
  end if;
  return jsonb_build_object('posts', posts, 'pinned', pinned);
end;
$$;
grant execute on function public.feed(text, timestamptz, int) to anon, authenticated;

-- Один пост (ссылка /news?post=…)
create or replace function public.get_post(p_id uuid)
returns jsonb
language sql
stable
security definer set search_path = public, private
as $$
  select private.post_json(p) from public.posts p
   where p.id = p_id and (p.status = 'published' or p.author_id = auth.uid() or public.is_staff());
$$;
grant execute on function public.get_post(uuid) to anon, authenticated;

-- Сколько объявлений ждут проверки (для модераторов)
create or replace function public.posts_to_review()
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when public.is_staff() then (select count(*)::int from public.posts where status = 'pending') else 0 end;
$$;
grant execute on function public.posts_to_review() to authenticated;

create or replace function public.post_comments_list(p_post uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'body', c.body, 'created_at', c.created_at,
           'author', (select jsonb_build_object('id', a.id, 'nickname', a.nickname, 'role', a.role)
                        from public.profiles a where a.id = c.author_id)
         ) order by c.created_at), '[]'::jsonb)
    from public.post_comments c
    join public.posts p on p.id = c.post_id and p.status = 'published'
   where c.post_id = p_post;
$$;
grant execute on function public.post_comments_list(uuid) to anon, authenticated;

-- Просмотры: сайт отправляет id постов, которые человек увидел (один раз на устройство)
create or replace function public.view_posts(p_ids uuid[])
returns void
language sql
security definer set search_path = public
as $$
  update public.posts set views = views + 1
   where id = any (p_ids[1:30]) and status = 'published';
$$;
grant execute on function public.view_posts(uuid[]) to anon, authenticated;

-- ---------- Публикация ----------

create or replace function public.create_post(p_kind text, p_body text, p_media text[] default '{}')
returns uuid
language plpgsql
security definer set search_path = public, private
as $$
declare
  staff boolean := public.is_staff();
  kind text := case when public.is_staff() and p_kind = 'news' then 'news' else 'ad' end;
  new_id uuid;
  nick text;
begin
  if not private.me_active() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_body), '') = '' and coalesce(array_length(p_media, 1), 0) = 0 then raise exception 'empty post'; end if;
  if not staff and (select count(*) from public.posts where author_id = auth.uid() and status = 'pending') >= 3 then
    raise exception 'too many pending';
  end if;

  insert into public.posts (kind, status, body, media, author_id, published_at)
  values (kind, case when staff then 'published' else 'pending' end, trim(coalesce(p_body, '')),
          coalesce(p_media, '{}'), auth.uid(), case when staff then now() end)
  returning id into new_id;

  if not staff then
    select nickname into nick from public.profiles where id = auth.uid();
    perform private.tg_to_admins(
      format(E'📢 <b>%s</b> прислал(а) объявление на проверку:\n\n%s',
             private.tg_esc(nick), private.tg_esc(left(p_body, 1500))),
      'Проверить', 'https://dreamworld-mc.github.io/app?review=1');
    perform private.notify_discord(private.discord_card('📢 Объявление на проверку', nick,
      jsonb_build_array(jsonb_build_object('name', 'Текст', 'value', left(coalesce(nullif(trim(p_body), ''), '—'), 1000)))));
  end if;
  return new_id;
end;
$$;
grant execute on function public.create_post(text, text, text[]) to authenticated;

-- Правка: модератор — любой пост, автор — своё объявление, пока оно не опубликовано
create or replace function public.edit_post(p_id uuid, p_body text, p_media text[])
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  p public.posts;
begin
  select * into p from public.posts where id = p_id;
  if p.id is null then raise exception 'not found'; end if;
  if not (public.is_staff() or (p.author_id = auth.uid() and p.status in ('pending', 'rejected') and private.me_active())) then
    raise exception 'forbidden';
  end if;
  if coalesce(trim(p_body), '') = '' and coalesce(array_length(p_media, 1), 0) = 0 then raise exception 'empty post'; end if;
  update public.posts
     set body = trim(coalesce(p_body, '')),
         -- текст из Telegram после правки на сайте становится обычным
         entities = case when trim(coalesce(p_body, '')) = p.body then entities end,
         media = coalesce(p_media, '{}'),
         status = case when p.status = 'rejected' and not public.is_staff() then 'pending' else p.status end,
         reject_reason = case when p.status = 'rejected' and not public.is_staff() then null else p.reject_reason end,
         edited_at = case when p.status = 'published' then now() else p.edited_at end
   where id = p_id;
end;
$$;
grant execute on function public.edit_post(uuid, text, text[]) to authenticated;

-- Решение по объявлению. Модератор может перед публикацией поправить текст (p_body).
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

  select chat_id into chat from public.telegram_links where profile_id = p.author_id;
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

create or replace function public.delete_post(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.posts where id = p_id and (public.is_staff() or author_id = auth.uid());
  if not found then raise exception 'forbidden'; end if;
end;
$$;
grant execute on function public.delete_post(uuid) to authenticated;

-- Закреп: одновременно закреплён только один пост
create or replace function public.pin_post(p_id uuid, p_pin boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  if p_pin then
    update public.posts set pinned = false where pinned and id <> p_id;
  end if;
  update public.posts set pinned = p_pin where id = p_id and status = 'published';
end;
$$;
grant execute on function public.pin_post(uuid, boolean) to authenticated;

-- ---------- Реакции и комментарии ----------

create or replace function public.react_post(p_id uuid, p_emoji text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not private.me_active() then raise exception 'forbidden'; end if;
  if not exists (select 1 from public.posts where id = p_id and status = 'published') then raise exception 'not found'; end if;
  if p_emoji is null or exists (select 1 from public.post_reactions
                                 where post_id = p_id and profile_id = auth.uid() and emoji = p_emoji) then
    delete from public.post_reactions where post_id = p_id and profile_id = auth.uid();
    return;
  end if;
  if p_emoji not in ('👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎') then raise exception 'bad emoji'; end if;
  insert into public.post_reactions (post_id, profile_id, emoji) values (p_id, auth.uid(), p_emoji)
  on conflict (post_id, profile_id) do update set emoji = excluded.emoji, created_at = now();
end;
$$;
grant execute on function public.react_post(uuid, text) to authenticated;

create or replace function public.add_comment(p_post uuid, p_body text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not private.me_active() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'empty message'; end if;
  if not exists (select 1 from public.posts where id = p_post and status = 'published') then raise exception 'not found'; end if;
  -- защита от флуда: не больше 5 комментариев в минуту
  if (select count(*) from public.post_comments where author_id = auth.uid() and created_at > now() - interval '1 minute') >= 5 then
    raise exception 'too fast';
  end if;
  insert into public.post_comments (post_id, author_id, body) values (p_post, auth.uid(), left(trim(p_body), 2000));
end;
$$;
grant execute on function public.add_comment(uuid, text) to authenticated;

create or replace function public.delete_comment(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.post_comments where id = p_id and (author_id = auth.uid() or public.is_staff());
  if not found then raise exception 'forbidden'; end if;
end;
$$;
grant execute on function public.delete_comment(uuid) to authenticated;

-- ---------- Канал Telegram → лента ----------

-- Какой канал переносить на сайт (по умолчанию @DreamWorldNews)
create or replace function public.bot_config()
returns jsonb
language sql
stable
security definer set search_path = public, private
as $$
  select jsonb_build_object(
    'token', (select value from private.settings where key = 'telegram_token'),
    'secret', (select value from private.settings where key = 'telegram_secret'),
    'welcome', (select value from private.settings where key = 'telegram_welcome'),
    'group', (select value::bigint from private.settings where key = 'telegram_group'),
    'channel', coalesce((select value from private.settings where key = 'telegram_channel'), 'DreamWorldNews'),
    'admins', coalesce((select jsonb_agg(t.chat_id) from public.telegram_links t
                         join public.profiles p on p.id = t.profile_id where p.role = 'admin'), '[]'::jsonb)
  );
$$;

-- Пост из канала. Альбом приходит несколькими сообщениями с одним ключом — склеиваем.
create or replace function public.bot_channel_post(p_key text, p_msg_id bigint, p_body text, p_entities jsonb,
                                                   p_media text[], p_url text, p_date timestamptz)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.posts (kind, status, body, entities, media, source, tg_key, tg_ids, tg_url, created_at, published_at)
  values ('news', 'published', left(coalesce(p_body, ''), 4096), p_entities, coalesce(p_media, '{}'), 'telegram',
          p_key, array[p_msg_id], p_url, p_date, p_date)
  on conflict (tg_key) do update
     set body = case when excluded.body <> '' then excluded.body else posts.body end,
         entities = case when excluded.body <> '' then excluded.entities else posts.entities end,
         media = (posts.media || excluded.media)[1:10],
         tg_ids = posts.tg_ids || excluded.tg_ids,
         tg_url = coalesce(posts.tg_url, excluded.tg_url);
$$;

-- Пост в канале отредактировали
create or replace function public.bot_channel_edit(p_msg_id bigint, p_body text, p_entities jsonb)
returns void
language sql
security definer set search_path = public
as $$
  update public.posts set body = left(p_body, 4096), entities = p_entities, edited_at = now()
   where source = 'telegram' and p_msg_id = any (tg_ids) and coalesce(p_body, '') <> '';
$$;

revoke execute on function public.bot_channel_post(text, bigint, text, jsonb, text[], text, timestamptz) from public, anon, authenticated;
revoke execute on function public.bot_channel_edit(bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.bot_channel_post(text, bigint, text, jsonb, text[], text, timestamptz) to service_role;
grant execute on function public.bot_channel_edit(bigint, text, jsonb) to service_role;

-- Подключение бота теперь получает и посты канала. Токен можно не вводить заново (p_token = null).
create or replace function public.admin_setup_telegram(p_token text, p_webhook_url text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  secret text := replace(gen_random_uuid()::text, '-', '');
  token text := coalesce(nullif(trim(p_token), ''), (select value from private.settings where key = 'telegram_token'));
  req bigint;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if token is null or token !~ '^[0-9]+:[A-Za-z0-9_-]{30,}$' then raise exception 'bad token'; end if;

  insert into private.settings (key, value) values ('telegram_token', token), ('telegram_secret', secret)
  on conflict (key) do update set value = excluded.value;

  select net.http_post(
    url := 'https://api.telegram.org/bot' || token || '/setWebhook',
    body := jsonb_build_object('url', p_webhook_url, 'secret_token', secret,
                               'allowed_updates', jsonb_build_array('message', 'channel_post', 'edited_channel_post')),
    headers := '{"Content-Type": "application/json"}'::jsonb
  ) into req;
  insert into private.settings (key, value) values ('telegram_setup_request', req::text)
  on conflict (key) do update set value = excluded.value;

  perform net.http_post(
    url := 'https://api.telegram.org/bot' || token || '/setMyCommands',
    body := jsonb_build_object('commands', jsonb_build_array(
      jsonb_build_object('command', 'start', 'description', 'О сервере и полезные ссылки'),
      jsonb_build_object('command', 'stop', 'description', 'Отключить уведомления о заявке')
    )),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || token || '/setMyCommands',
    body := jsonb_build_object('scope', jsonb_build_object('type', 'all_chat_administrators'), 'commands', jsonb_build_array(
      jsonb_build_object('command', 'bind', 'description', 'Присылать заявки и сообщения в эту группу'),
      jsonb_build_object('command', 'unbind', 'description', 'Больше не присылать сюда заявки')
    )),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
end;
$$;

-- Канал для ленты меняется в админ-панели
create or replace function public.admin_get_setting(p_key text)
returns text
language plpgsql
stable
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_key not in ('telegram_welcome', 'telegram_channel') then raise exception 'secret setting'; end if;
  return (select value from private.settings where key = p_key);
end;
$$;
