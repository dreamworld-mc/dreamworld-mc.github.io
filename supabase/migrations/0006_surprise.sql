-- =====================================================================
-- DreamWorld — режим «сюрприза» и аватарки комментаторов в ленте
--  • пока сайт не открыт для игроков (настройка site_public), бот его не упоминает;
--  • у поста в ленте — до трёх последних комментаторов (аватарки, как в Telegram).
-- Выполнять ПОСЛЕ 0005
-- =====================================================================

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
    'site_public', exists (select 1 from private.settings where key = 'site_public' and value = '1'),
    'admins', coalesce((select jsonb_agg(t.chat_id) from public.telegram_links t
                         join public.profiles p on p.id = t.profile_id where p.role = 'admin'), '[]'::jsonb)
  );
$$;
revoke execute on function public.bot_config() from public, anon, authenticated;
grant execute on function public.bot_config() to service_role;

create or replace function public.admin_get_setting(p_key text)
returns text
language plpgsql
stable
security definer set search_path = public, private
as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_key not in ('telegram_welcome', 'telegram_channel', 'site_public') then raise exception 'secret setting'; end if;
  return (select value from private.settings where key = p_key);
end;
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
    'comments', (select count(*) from public.post_comments where post_id = p.id),
    'commenters', coalesce((select jsonb_agg(x.nickname) from (
                    select a.nickname, max(c.created_at) last
                      from public.post_comments c join public.profiles a on a.id = c.author_id
                     where c.post_id = p.id group by a.nickname order by last desc limit 3) x), '[]'::jsonb)
  );
$$;
