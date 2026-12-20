-- DreamWorld — комментарии из группы обсуждения канала приходят на сайт сразу (через бота).
-- Бот только молча читает группу: ничего туда не пишет.
-- Реакции на посты канала тоже обновляются сразу, а не раз в час.

-- группа обсуждения канала (бот узнаёт её сам по первому пересланному посту)
insert into private.settings (key, value) values ('telegram_discussion', '-1002193908944')
on conflict (key) do nothing;

-- сообщение в группе обсуждения, к которому Telegram цепляет комментарии поста → номер поста в канале
create table if not exists private.tg_post_threads (
  msg_id  bigint primary key,
  post_tg bigint not null
);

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
    'discussion', (select value::bigint from private.settings where key = 'telegram_discussion'),
    'channel', coalesce((select value from private.settings where key = 'telegram_channel'), 'DreamWorldNews'),
    'site_public', exists (select 1 from private.settings where key = 'site_public' and value = '1'),
    'admins', coalesce((select jsonb_agg(t.chat_id) from public.telegram_links t
                         join public.profiles p on p.id = t.profile_id where p.role = 'admin'), '[]'::jsonb)
  );
$$;
revoke execute on function public.bot_config() from public, anon, authenticated;
grant execute on function public.bot_config() to service_role;

-- пост канала переслан в группу обсуждения: запоминаем, к какому посту его ветка
create or replace function public.bot_thread(p_chat bigint, p_msg bigint, p_post_tg bigint)
returns void
language sql
security definer set search_path = public, private
as $$
  insert into private.settings (key, value) values ('telegram_discussion', p_chat::text)
  on conflict (key) do update set value = excluded.value;
  insert into private.tg_post_threads (msg_id, post_tg) values (p_msg, p_post_tg)
  on conflict (msg_id) do update set post_tg = excluded.post_tg;
$$;

-- к какому посту сайта относится комментарий: по ветке, по пересланному посту или по комментарию, на который ответили
create or replace function public.bot_comment_target(p_thread bigint, p_post_tg bigint, p_reply_to bigint, p_tg_id bigint)
returns jsonb
language plpgsql
stable
security definer set search_path = public, private
as $$
declare
  tg bigint := coalesce(p_post_tg, (select post_tg from private.tg_post_threads where msg_id = p_thread));
  pid uuid;
begin
  if exists (select 1 from private.tg_hidden where kind = 'comment' and tg_id = p_tg_id) then return null; end if;
  if tg is not null then
    select id into pid from public.posts
     where source = 'telegram' and tg_ids @> array[tg] order by created_at limit 1;
  end if;
  if pid is null and p_reply_to is not null then
    select c.post_id into pid from public.post_comments c where c.tg_id = p_reply_to limit 1;
    select coalesce(tg, p.tg_ids[1]) into tg from public.posts p where p.id = pid;
  end if;
  if pid is null then return null; end if;
  return jsonb_build_object('post_id', pid, 'post_tg', tg);
end;
$$;

-- аватарка, уже сохранённая для этого имени
create or replace function public.bot_known_avatar(p_name text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select tg_avatar from public.post_comments where tg_name = p_name and tg_avatar is not null limit 1;
$$;

revoke execute on function public.bot_thread(bigint, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.bot_comment_target(bigint, bigint, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.bot_known_avatar(text) from public, anon, authenticated;
grant execute on function public.bot_thread(bigint, bigint, bigint) to service_role;
grant execute on function public.bot_comment_target(bigint, bigint, bigint, bigint) to service_role;
grant execute on function public.bot_known_avatar(text) to service_role;

-- Подключение бота: теперь он получает ещё правки сообщений и реакции на посты канала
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
                               'allowed_updates', jsonb_build_array('message', 'edited_message', 'channel_post', 'edited_channel_post', 'message_reaction_count')),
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


-- сразу переподключаем вебхук с новым списком событий (адрес и секрет прежние)
select net.http_post(
  url := 'https://api.telegram.org/bot' || (select value from private.settings where key = 'telegram_token') || '/setWebhook',
  body := jsonb_build_object(
    'url', 'https://vbiqlefveihyqesfctrk.supabase.co/functions/v1/telegram-bot',
    'secret_token', (select value from private.settings where key = 'telegram_secret'),
    'allowed_updates', jsonb_build_array('message', 'edited_message', 'channel_post', 'edited_channel_post', 'message_reaction_count')),
  headers := '{"Content-Type": "application/json"}'::jsonb
) where exists (select 1 from private.settings where key = 'telegram_token');
