-- DreamWorld — ответы на посты канала.
-- Если пост в Telegram был ответом на другой пост, на сайте над ним показывается цитата,
-- как в самом Telegram. Храним номер сообщения в канале, а пост находим при чтении:
-- так ответ «найдёт» свой пост, даже если тот перенесли позже.

alter table public.posts add column if not exists reply_tg bigint;
create index if not exists posts_tg_ids_idx on public.posts using gin (tg_ids);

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
                     where c.post_id = p.id group by a.nickname order by last desc limit 3) x), '[]'::jsonb),
    'reply', case when p.reply_tg is not null then coalesce(
               (select jsonb_build_object('id', r.id, 'body', left(r.body, 300), 'media', r.media[1])
                  from public.posts r
                 where r.source = 'telegram' and r.status = 'published' and r.tg_ids @> array[p.reply_tg]
                 order by r.created_at limit 1),
               jsonb_build_object('id', null, 'body', null, 'media', null, 'url', p.tg_url)) end
  );
$$;
