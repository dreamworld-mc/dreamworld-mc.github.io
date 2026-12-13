-- =====================================================================
-- DreamWorld — Telegram-бот @Dreamworld_tickets_bot
--  • уведомления игрокам: вопрос администрации, решение по заявке;
--  • уведомления администраторам: новые заявки и ответы игроков;
--  • сообщения боту пересылаются администраторам, их ответы — обратно (как в Livegram);
--  • можно подключить группу администрации: всё приходит туда, отвечает любой участник;
--    ответ на уведомление о заявке становится вопросом игроку в переписке на сайте;
--  • приветствие по /start (текст меняется в админ-панели).
-- Выполнять ПОСЛЕ 0003: SQL Editor → New query → вставить → Run
-- =====================================================================

-- Привязка Telegram — отдельно от профиля: профили видны всем, а это видит только сам игрок
create table if not exists public.telegram_links (
  profile_id  uuid primary key references public.profiles (id) on delete cascade,
  chat_id     bigint not null unique,
  username    text,
  linked_at   timestamptz not null default now()
);
alter table public.telegram_links enable row level security;
drop policy if exists "own telegram link" on public.telegram_links;
create policy "own telegram link" on public.telegram_links for select using (profile_id = auth.uid());

-- Коды привязки Telegram: живут 15 минут. Напрямую таблица недоступна никому.
create table if not exists public.telegram_link_codes (
  code        text primary key,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  expires_at  timestamptz not null default now() + interval '15 minutes'
);
alter table public.telegram_link_codes enable row level security;

-- Какому игроку ответить, когда админ отвечает на пересланное сообщение
create table if not exists private.tg_threads (
  admin_chat_id  bigint not null,
  admin_msg_id   bigint not null,
  user_chat_id   bigint not null,
  created_at     timestamptz not null default now(),
  primary key (admin_chat_id, admin_msg_id)
);

-- ---------- Отправка сообщений ----------

create or replace function private.tg_esc(t text)
returns text
language sql
immutable
as $$
  select replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
$$;

-- Сообщение в чат (HTML). Кнопка-ссылка — по желанию.
create or replace function private.tg_send(p_chat bigint, p_text text, p_button text default null, p_url text default null)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  token text;
  body jsonb;
begin
  select value into token from private.settings where key = 'telegram_token';
  if token is null or p_chat is null then return; end if;
  body := jsonb_build_object(
    'chat_id', p_chat,
    'text', left(p_text, 4000),
    'parse_mode', 'HTML',
    'disable_web_page_preview', true
  );
  if p_button is not null then
    body := body || jsonb_build_object('reply_markup', jsonb_build_object(
      'inline_keyboard', jsonb_build_array(jsonb_build_array(jsonb_build_object('text', p_button, 'url', p_url)))
    ));
  end if;
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || token || '/sendMessage',
    body := body,
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
exception when others then
  raise warning 'telegram send failed: %', sqlerrm;
end;
$$;

create or replace function private.tg_to_admins(p_text text, p_button text default null, p_url text default null)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  c bigint;
  grp bigint := (select value::bigint from private.settings where key = 'telegram_group');
begin
  -- подключена группа администрации — всё идёт туда
  if grp is not null then
    perform private.tg_send(grp, p_text, p_button, p_url);
    return;
  end if;
  for c in select t.chat_id from public.telegram_links t join public.profiles p on p.id = t.profile_id
           where p.role = 'admin' loop
    perform private.tg_send(c, p_text, p_button, p_url);
  end loop;
end;
$$;

-- ---------- Уведомления о заявках (триггер) ----------

create or replace function private.on_application_tg()
returns trigger
language plpgsql
security definer set search_path = public, private
as $$
declare
  p public.profiles;
  chat bigint;
  admin_msg text;
  player_msg text;
  site constant text := 'https://dreamworld-mc.github.io';
begin
  select * into p from public.profiles where id = new.profile_id;
  select chat_id into chat from public.telegram_links where profile_id = new.profile_id;
  -- сообщения, добавленные в этой же операции (у них created_at = now())
  select body into admin_msg from public.application_messages
   where application_id = new.id and from_admin and created_at = now() order by created_at desc limit 1;
  select body into player_msg from public.application_messages
   where application_id = new.id and not from_admin and created_at = now() order by created_at desc limit 1;

  -- новая или изменённая заявка → администраторам
  if tg_op = 'INSERT'
     or (new.status = 'pending' and (old.plans, old.about, old.attachments) is distinct from (new.plans, new.about, new.attachments)) then
    perform private.tg_to_admins(
      format(E'%s от <b>%s</b>\n\n<b>Откуда узнал и планы:</b>\n%s\n\n<b>О себе:</b>\n%s%s',
        case when tg_op = 'INSERT' then '📩 Новая заявка' else '✏️ Заявка изменена' end,
        private.tg_esc(p.nickname), private.tg_esc(left(new.plans, 1200)), private.tg_esc(left(new.about, 1200)),
        case when array_length(new.attachments, 1) > 0
             then format(E'\n\n📎 Вложений: %s', array_length(new.attachments, 1)) else '' end)
        || E'\n\n<i>Ответь на это сообщение, чтобы задать игроку вопрос.</i>',
      'Открыть заявку', site || '/app/admin?app=' || new.id);
    return new;
  end if;

  if tg_op <> 'UPDATE' then return new; end if;

  -- игрок ответил → администраторам
  if player_msg is not null then
    perform private.tg_to_admins(
      format(E'💬 <b>%s</b> ответил(а) по заявке:\n\n%s', private.tg_esc(p.nickname), private.tg_esc(left(player_msg, 3000))),
      'Открыть заявку', site || '/app/admin?app=' || new.id);
  end if;

  -- вопрос администрации → игроку
  if new.status = 'question' and admin_msg is not null then
    perform private.tg_send(chat,
      format(E'❓ <b>У администрации вопрос по твоей заявке:</b>\n\n%s\n\n<i>Ответь на это сообщение — ответ попадёт в заявку.</i>',
        private.tg_esc(left(admin_msg, 3000))),
      'Открыть заявку на сайте', site || '/app?app=' || new.id);
  end if;

  -- решение → игроку
  if new.status = 'approved' and old.status <> 'approved' then
    perform private.tg_send(chat,
      format(E'🎉 <b>Заявка одобрена!</b> Добро пожаловать на DreamWorld.%s\n\nIP, сборка и кабинет игрока — на сайте.',
        case when admin_msg is not null then E'\n\n💬 ' || private.tg_esc(left(admin_msg, 2000)) else '' end),
      'Открыть сайт', site || '/app');
  elsif new.status = 'rejected' and old.status <> 'rejected' then
    perform private.tg_send(chat,
      format(E'😔 <b>Заявка отклонена.</b>%s\n\nЕё можно исправить и отправить снова.',
        case when admin_msg is not null then E'\n\n💬 ' || private.tg_esc(left(admin_msg, 2000)) else '' end),
      'Исправить заявку', site || '/app');
  end if;
  return new;
end;
$$;

drop trigger if exists applications_telegram on public.applications;
create trigger applications_telegram
  after insert or update on public.applications
  for each row execute function private.on_application_tg();

-- Игрок сам сменил ник после одобрения → администраторам
create or replace function private.on_nick_tg()
returns trigger
language plpgsql
security definer set search_path = public, private
as $$
begin
  if new.nickname <> old.nickname and new.status = 'approved' and auth.uid() = new.id then
    perform private.tg_to_admins(format(
      E'✏️ <b>%s</b> сменил(а) ник на <b>%s</b>. Обнови белый список:\n<code>/whitelist remove %s</code>\n<code>/whitelist add %s</code>',
      private.tg_esc(old.nickname), private.tg_esc(new.nickname), private.tg_esc(old.nickname), private.tg_esc(new.nickname)));
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_nick_telegram on public.profiles;
create trigger profiles_nick_telegram
  after update of nickname on public.profiles
  for each row execute function private.on_nick_tg();

-- ---------- Для сайта ----------

-- Код для кнопки «Получать уведомления в Telegram»
create or replace function public.create_telegram_link()
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  c text := replace(gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from public.telegram_link_codes where profile_id = auth.uid() or expires_at < now();
  insert into public.telegram_link_codes (code, profile_id) values (c, auth.uid());
  return c;
end;
$$;
grant execute on function public.create_telegram_link() to authenticated;

create or replace function public.telegram_unlink()
returns void
language sql
security definer set search_path = public
as $$
  delete from public.telegram_links where profile_id = auth.uid();
$$;
grant execute on function public.telegram_unlink() to authenticated;

-- Подключение бота из админ-панели: сохраняем токен и регистрируем адрес для сообщений
create or replace function public.admin_setup_telegram(p_token text, p_webhook_url text)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  secret text := replace(gen_random_uuid()::text, '-', '');
  token text := trim(p_token);
  req bigint;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if token !~ '^[0-9]+:[A-Za-z0-9_-]{30,}$' then raise exception 'bad token'; end if;

  insert into private.settings (key, value) values ('telegram_token', token), ('telegram_secret', secret)
  on conflict (key) do update set value = excluded.value;

  select net.http_post(
    url := 'https://api.telegram.org/bot' || token || '/setWebhook',
    body := jsonb_build_object('url', p_webhook_url, 'secret_token', secret,
                               'allowed_updates', jsonb_build_array('message'), 'drop_pending_updates', true),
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
grant execute on function public.admin_setup_telegram(text, text) to authenticated;

-- Ответ Telegram на подключение (появляется через пару секунд)
create or replace function public.admin_telegram_status()
returns jsonb
language plpgsql
security definer set search_path = public, private
as $$
declare
  req bigint;
  res record;
  grp jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  grp := jsonb_build_object('group', (select value from private.settings where key = 'telegram_group_title'));
  select value::bigint into req from private.settings where key = 'telegram_setup_request';
  if req is null then return grp || jsonb_build_object('state', 'none'); end if;
  select status_code, content, error_msg into res from net._http_response where id = req;
  if not found then return grp || jsonb_build_object('state', 'waiting'); end if;
  return grp || jsonb_build_object('state', case when res.status_code = 200 then 'ok' else 'error' end,
                                   'status', res.status_code, 'detail', coalesce(res.content, res.error_msg));
end;
$$;
grant execute on function public.admin_telegram_status() to authenticated;

-- Отвязать группу администрации (уведомления снова пойдут админам в личку)
create or replace function public.admin_telegram_unbind_group()
returns void
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  delete from private.settings where key in ('telegram_group', 'telegram_group_title');
end;
$$;
grant execute on function public.admin_telegram_unbind_group() to authenticated;

-- Проверка бота: спрашиваем у Telegram, доходят ли до нас сообщения (ответ — в admin_telegram_check_result)
create or replace function public.admin_telegram_check()
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  token text := (select value from private.settings where key = 'telegram_token');
  req bigint;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if token is null then raise exception 'no token'; end if;
  select net.http_post(
    url := 'https://api.telegram.org/bot' || token || '/getWebhookInfo',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb
  ) into req;
  insert into private.settings (key, value) values ('telegram_check_request', req::text)
  on conflict (key) do update set value = excluded.value;
end;
$$;
grant execute on function public.admin_telegram_check() to authenticated;

create or replace function public.admin_telegram_check_result()
returns jsonb
language plpgsql
security definer set search_path = public, private
as $$
declare
  req bigint := (select value::bigint from private.settings where key = 'telegram_check_request');
  res record;
  admin_linked boolean;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  admin_linked := exists (select 1 from public.telegram_links where profile_id = auth.uid());
  select status_code, content, error_msg into res from net._http_response where id = req;
  if not found then return jsonb_build_object('state', 'waiting', 'admin_linked', admin_linked); end if;
  return jsonb_build_object('state', 'done', 'admin_linked', admin_linked,
    'info', case when res.status_code = 200 then (res.content::jsonb)->'result' end,
    'error', case when res.status_code <> 200 then coalesce(res.content, res.error_msg) end);
end;
$$;
grant execute on function public.admin_telegram_check_result() to authenticated;

-- Текст приветствия бота
create or replace function public.admin_get_setting(p_key text)
returns text
language plpgsql
stable
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_key not in ('telegram_welcome') then raise exception 'secret setting'; end if;
  return (select value from private.settings where key = p_key);
end;
$$;
grant execute on function public.admin_get_setting(text) to authenticated;

create or replace function public.admin_settings()
returns table (key text, is_set boolean)
language sql
stable
security definer set search_path = public, private
as $$
  select k, exists (select 1 from private.settings s where s.key = k)
  from unnest(array['discord_webhook', 'telegram_token']) as k
  where public.is_admin();
$$;

-- ---------- Для самого бота (вызывает только функция telegram-bot) ----------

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
    'admins', coalesce((select jsonb_agg(t.chat_id) from public.telegram_links t
                         join public.profiles p on p.id = t.profile_id where p.role = 'admin'), '[]'::jsonb)
  );
$$;

-- Привязка по коду из ссылки t.me/бот?start=link_КОД. Возвращает ник или null.
create or replace function public.bot_link(p_code text, p_chat bigint, p_username text)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  pid uuid;
  nick text;
begin
  delete from public.telegram_link_codes where code = p_code and expires_at > now() returning profile_id into pid;
  if pid is null then return null; end if;
  delete from public.telegram_links where chat_id = p_chat or profile_id = pid;
  insert into public.telegram_links (profile_id, chat_id, username) values (pid, p_chat, nullif(p_username, ''));
  select nickname into nick from public.profiles where id = pid;
  return nick;
end;
$$;

create or replace function public.bot_unlink(p_chat bigint)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.telegram_links where chat_id = p_chat;
  return found;
end;
$$;

create or replace function public.bot_nickname(p_chat bigint)
returns text
language sql
stable
security definer set search_path = public
as $$
  select p.nickname from public.telegram_links t join public.profiles p on p.id = t.profile_id where t.chat_id = p_chat;
$$;

create or replace function public.bot_save_thread(p_admin_chat bigint, p_admin_msg bigint, p_user_chat bigint)
returns void
language sql
security definer set search_path = public, private
as $$
  insert into private.tg_threads (admin_chat_id, admin_msg_id, user_chat_id)
  values (p_admin_chat, p_admin_msg, p_user_chat)
  on conflict do nothing;
  delete from private.tg_threads where created_at < now() - interval '60 days';
$$;

create or replace function public.bot_find_thread(p_admin_chat bigint, p_admin_msg bigint)
returns bigint
language sql
stable
security definer set search_path = public, private
as $$
  select user_chat_id from private.tg_threads where admin_chat_id = p_admin_chat and admin_msg_id = p_admin_msg;
$$;

-- Подключить группу администрации: команду /bind должен отправить админ сайта с подключённым Telegram
create or replace function public.bot_set_group(p_chat bigint, p_title text, p_from bigint)
returns boolean
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not exists (select 1 from public.telegram_links t join public.profiles p on p.id = t.profile_id
                  where t.chat_id = p_from and p.role = 'admin') then
    return false;
  end if;
  insert into private.settings (key, value) values ('telegram_group', p_chat::text), ('telegram_group_title', coalesce(p_title, 'Группа'))
  on conflict (key) do update set value = excluded.value;
  return true;
end;
$$;

create or replace function public.bot_unset_group(p_chat bigint, p_from bigint)
returns boolean
language plpgsql
security definer set search_path = public, private
as $$
begin
  if not exists (select 1 from public.telegram_links t join public.profiles p on p.id = t.profile_id
                  where t.chat_id = p_from and p.role = 'admin') then
    return false;
  end if;
  delete from private.settings where key in ('telegram_group', 'telegram_group_title')
     and exists (select 1 from private.settings where key = 'telegram_group' and value = p_chat::text);
  return true;
end;
$$;

-- Группа стала супергруппой — у неё новый id
create or replace function public.bot_migrate_group(p_old bigint, p_new bigint)
returns void
language sql
security definer set search_path = public, private
as $$
  update private.settings set value = p_new::text where key = 'telegram_group' and value = p_old::text;
$$;

-- Ответ в группе на уведомление о заявке → вопрос игроку. Возвращает ник или код ошибки (начинается с «!»).
create or replace function public.bot_ask(p_app uuid, p_body text, p_from bigint)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  app public.applications;
  author uuid;
begin
  select * into app from public.applications where id = p_app;
  if app.id is null then return '!not found'; end if;
  if app.status not in ('pending', 'question') then return '!closed'; end if;
  if coalesce(trim(p_body), '') = '' then return '!empty'; end if;
  select t.profile_id into author from public.telegram_links t join public.profiles p on p.id = t.profile_id
   where t.chat_id = p_from and p.role in ('admin', 'moderator');
  insert into public.application_messages (application_id, author_id, from_admin, body)
  values (app.id, author, true, left(trim(p_body), 4000));
  update public.applications set status = 'question', updated_at = now() where id = app.id;
  return (select nickname from public.profiles where id = app.profile_id);
end;
$$;

-- Игрок ответил боту на вопрос администрации → ответ в заявку
create or replace function public.bot_player_reply(p_chat bigint, p_app uuid, p_body text)
returns boolean
language plpgsql
security definer set search_path = public, private
as $$
declare
  app public.applications;
  nick text;
begin
  select a.* into app from public.applications a join public.telegram_links t on t.profile_id = a.profile_id
   where a.id = p_app and t.chat_id = p_chat;
  if app.id is null or app.status not in ('pending', 'question') or coalesce(trim(p_body), '') = '' then
    return false;
  end if;
  insert into public.application_messages (application_id, author_id, from_admin, body)
  values (app.id, app.profile_id, false, left(trim(p_body), 4000));
  update public.applications set status = 'pending', updated_at = now(), player_seen_at = now() where id = app.id;
  select nickname into nick from public.profiles where id = app.profile_id;
  perform private.notify_discord(private.discord_card(
    '💬 Игрок ответил на вопрос', nick,
    jsonb_build_array(jsonb_build_object('name', 'Ответ', 'value', left(trim(p_body), 1000)))
  ));
  return true;
end;
$$;

-- Функции бота недоступны ни гостям, ни игрокам — только серверной функции
revoke execute on function public.bot_config() from public, anon, authenticated;
revoke execute on function public.bot_link(text, bigint, text) from public, anon, authenticated;
revoke execute on function public.bot_unlink(bigint) from public, anon, authenticated;
revoke execute on function public.bot_nickname(bigint) from public, anon, authenticated;
revoke execute on function public.bot_save_thread(bigint, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.bot_find_thread(bigint, bigint) from public, anon, authenticated;
grant execute on function public.bot_config() to service_role;
grant execute on function public.bot_link(text, bigint, text) to service_role;
grant execute on function public.bot_unlink(bigint) to service_role;
grant execute on function public.bot_nickname(bigint) to service_role;
grant execute on function public.bot_save_thread(bigint, bigint, bigint) to service_role;
grant execute on function public.bot_find_thread(bigint, bigint) to service_role;
revoke execute on function public.bot_set_group(bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.bot_set_group(bigint, text, bigint) to service_role;
revoke execute on function public.bot_unset_group(bigint, bigint) from public, anon, authenticated;
grant execute on function public.bot_unset_group(bigint, bigint) to service_role;
revoke execute on function public.bot_migrate_group(bigint, bigint) from public, anon, authenticated;
grant execute on function public.bot_migrate_group(bigint, bigint) to service_role;
revoke execute on function public.bot_ask(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.bot_ask(uuid, text, bigint) to service_role;
revoke execute on function public.bot_player_reply(bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.bot_player_reply(bigint, uuid, text) to service_role;
