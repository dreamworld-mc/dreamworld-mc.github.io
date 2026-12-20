-- DreamWorld — синхронизация с Telegram-каналом: реакции, подпись автора, комментарии.
-- Удалённые на сайте посты и комментарии канала больше не возвращаются при переносе.
-- Свежие посты канала обновляются каждый час (просмотры, реакции, новые комментарии).

-- ---------- Посты ----------
alter table public.posts
  add column if not exists tg_reactions jsonb,   -- {"🔥": 4, "⚡": 2} — реакции подписчиков канала
  add column if not exists tg_author text;       -- подпись автора поста в канале

-- ---------- Комментарии из обсуждения канала ----------
alter table public.post_comments drop constraint if exists post_comments_body_check;
alter table public.post_comments add constraint post_comments_body_check check (char_length(body) <= 4000);
alter table public.post_comments
  add column if not exists tg_id bigint,          -- номер сообщения в группе обсуждения
  add column if not exists tg_name text,
  add column if not exists tg_avatar text,
  add column if not exists tg_color smallint,
  add column if not exists entities jsonb,
  add column if not exists media text[] not null default '{}',
  add column if not exists doc jsonb,             -- файл: {"title", "size", "url"}
  add column if not exists reply_tg bigint;       -- ответ на другой комментарий
do $$ begin
  alter table public.post_comments add constraint post_comments_tg unique (post_id, tg_id);
exception when duplicate_table or duplicate_object then null; end $$;

-- ---------- Удалённое на сайте не возвращается при переносе ----------
create table if not exists private.tg_hidden (
  kind      text not null check (kind in ('post', 'comment')),
  tg_id     bigint not null,
  hidden_at timestamptz not null default now(),
  primary key (kind, tg_id)
);

create or replace function public.delete_post(p_id uuid)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  p public.posts;
begin
  select * into p from public.posts where id = p_id and (public.is_staff() or author_id = auth.uid());
  if not found then raise exception 'forbidden'; end if;
  if p.source = 'telegram' then
    insert into private.tg_hidden (kind, tg_id) select 'post', unnest(p.tg_ids) on conflict do nothing;
  end if;
  delete from public.posts where id = p_id;
end;
$$;
grant execute on function public.delete_post(uuid) to authenticated;

create or replace function public.delete_comment(p_id uuid)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  c public.post_comments;
begin
  select * into c from public.post_comments where id = p_id and (author_id = auth.uid() or public.is_staff());
  if not found then raise exception 'forbidden'; end if;
  if c.tg_id is not null then
    insert into private.tg_hidden (kind, tg_id) values ('comment', c.tg_id) on conflict do nothing;
  end if;
  delete from public.post_comments where id = p_id;
end;
$$;
grant execute on function public.delete_comment(uuid) to authenticated;

-- для функции переноса: что пропускать
create or replace function public.bot_tg_hidden()
returns jsonb
language sql
stable
security definer set search_path = public, private
as $$
  select jsonb_build_object(
    'posts', coalesce((select jsonb_agg(tg_id) from private.tg_hidden where kind = 'post'), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(tg_id) from private.tg_hidden where kind = 'comment'), '[]'::jsonb)
  );
$$;
revoke execute on function public.bot_tg_hidden() from public, anon, authenticated;
grant execute on function public.bot_tg_hidden() to service_role;

-- ---------- Реакции: те же, что в Telegram ----------
create or replace function private.reaction_ok(e text)
returns boolean
language sql
immutable
as $$
  select replace(e, U&'\FE0F', '') = any (array[
    '👍','👎','❤','🔥','🥰','👏','😁','🤔','🤯','😱','🤬','😢','🎉','🤩','🤮','💩','🙏','👌','🕊','🤡','🥱',
    '🥴','😍','🐳','❤‍🔥','🌚','🌭','💯','🤣','⚡','🍌','🏆','💔','🤨','😐','🍓','🍾','💋','😈','😴','😭',
    '🤓','👻','👨‍💻','👀','🎃','🙈','😇','😨','🤝','✍','🤗','🫡','🎅','🎄','☃','💅','🤪','🗿','🆒','💘','🙉',
    '🦄','😘','💊','🙊','😎','👾','🤷','😡','😂','😮'
  ]);
$$;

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
  if not private.reaction_ok(p_emoji) then raise exception 'bad emoji'; end if;
  insert into public.post_reactions (post_id, profile_id, emoji) values (p_id, auth.uid(), p_emoji)
  on conflict (post_id, profile_id) do update set emoji = excluded.emoji, created_at = now();
end;
$$;
grant execute on function public.react_post(uuid, text) to authenticated;

-- ---------- Пост целиком: реакции сайта + канала, подпись, комментаторы из Telegram ----------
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
    'signature', p.tg_author,
    'reject_reason', case when p.author_id = auth.uid() or public.is_staff() then p.reject_reason end,
    'author', (select jsonb_build_object('id', a.id, 'nickname', a.nickname, 'role', a.role)
                 from public.profiles a where a.id = p.author_id),
    'reactions', coalesce((select jsonb_agg(jsonb_build_object('emoji', r.emoji, 'count', r.n) order by r.n desc, r.emoji)
                             from (select emoji, sum(n)::int n from (
                                     select emoji, count(*) n from public.post_reactions where post_id = p.id group by emoji
                                     union all
                                     select key, value::int from jsonb_each_text(coalesce(p.tg_reactions, '{}'::jsonb))
                                   ) x group by emoji) r), '[]'::jsonb),
    'my_reaction', (select emoji from public.post_reactions where post_id = p.id and profile_id = auth.uid()),
    'comments', (select count(*) from public.post_comments where post_id = p.id),
    'commenters', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'avatar', x.avatar, 'tg', x.tg) order by x.last desc)
                  from (select coalesce(a.nickname, c.tg_name) as name, max(c.tg_avatar) as avatar,
                               c.author_id is null as tg, max(c.created_at) as last
                          from public.post_comments c left join public.profiles a on a.id = c.author_id
                         where c.post_id = p.id
                         group by 1, 3 order by 4 desc limit 3) x), '[]'::jsonb),
    'reply', case when p.reply_tg is not null then coalesce(
               (select jsonb_build_object('id', r.id, 'body', left(r.body, 300), 'media', r.media[1])
                  from public.posts r
                 where r.source = 'telegram' and r.status = 'published' and r.tg_ids @> array[p.reply_tg]
                 order by r.created_at limit 1),
               jsonb_build_object('id', null, 'body', null, 'media', null, 'url', p.tg_url)) end
  );
$$;

create or replace function public.post_comments_list(p_post uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'body', c.body, 'created_at', c.created_at,
           'entities', c.entities, 'media', to_jsonb(c.media), 'doc', c.doc,
           'author', (select jsonb_build_object('id', a.id, 'nickname', a.nickname, 'role', a.role)
                        from public.profiles a where a.id = c.author_id),
           'tg', case when c.tg_id is not null
                      then jsonb_build_object('name', c.tg_name, 'avatar', c.tg_avatar, 'color', c.tg_color) end,
           'reply', case when c.reply_tg is not null then
                      (select jsonb_build_object('name', r.tg_name, 'body', left(r.body, 140),
                                                 'media', coalesce(array_length(r.media, 1), 0) > 0, 'doc', r.doc->>'title')
                         from public.post_comments r where r.post_id = c.post_id and r.tg_id = c.reply_tg) end
         ) order by c.created_at), '[]'::jsonb)
    from public.post_comments c
    join public.posts p on p.id = c.post_id and p.status = 'published'
   where c.post_id = p_post;
$$;
grant execute on function public.post_comments_list(uuid) to anon, authenticated;

-- ---------- Обновление раз в час ----------
-- Первая страница канала (20 свежих постов): просмотры, реакции, новые комментарии.
-- Адрес — функция channel-import этого проекта; ключ — секрет бота из настроек.
create extension if not exists pg_cron;
select cron.unschedule('channel-sync') where exists (select 1 from cron.job where jobname = 'channel-sync');
select cron.schedule(
  'channel-sync',
  '23 * * * *',
  $job$
  select net.http_post(
    url := 'https://vbiqlefveihyqesfctrk.supabase.co/functions/v1/channel-import',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-import-key', (select value from private.settings where key = 'telegram_secret')),
    timeout_milliseconds := 150000
  );
  $job$
);
