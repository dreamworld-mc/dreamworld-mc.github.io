-- DreamWorld — вкладка «Города», свой цвет профиля, GIF-обложки.

-- GIF для обложек профиля (mp4 и webm уже разрешены)
update storage.buckets
   set allowed_mime_types = array(select distinct unnest(allowed_mime_types || array['image/gif']))
 where id = 'attachments';

-- цвет профиля: из палитры или свой (#rrggbb)
alter table public.profiles drop constraint if exists profiles_card;
alter table public.profiles add constraint profiles_card check (
  char_length(coalesce(status_text, '')) <= 80 and char_length(coalesce(cover, '')) <= 300
  and (accent is null or accent ~ '^(#[0-9a-f]{6}|[a-z]{3,12})$'));

create or replace function public.save_profile(p jsonb)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  v_cover text := nullif(trim(p ->> 'cover'), '');
  v_accent text := lower(nullif(trim(p ->> 'accent'), ''));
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
  if v_accent is not null and v_accent !~ '^(#[0-9a-f]{6}|[a-z]{3,12})$' then raise exception 'bad accent'; end if;
  if tg is not null and tg !~ '^[A-Za-z0-9_]{4,32}$' then raise exception 'bad telegram'; end if;
  if tw is not null and tw !~ '^[A-Za-z0-9_]{3,25}$' then raise exception 'bad twitch'; end if;
  if yt is not null and yt !~ '^(@[A-Za-z0-9_.-]{3,30}|https://(www\.|m\.)?youtube\.com/[^\s<>"]{2,80})$' then raise exception 'bad youtube'; end if;
  if dc is not null and char_length(dc) > 40 then raise exception 'bad discord'; end if;

  update public.profiles
     set bio = nullif(left(trim(coalesce(p ->> 'bio', '')), 500), ''),
         status_text = nullif(left(trim(coalesce(p ->> 'status_text', '')), 80), ''),
         accent = v_accent,
         cover = v_cover
   where id = auth.uid();

  insert into public.profile_private (id, links, updated_at)
  values (auth.uid(), jsonb_strip_nulls(jsonb_build_object('discord', dc, 'telegram', tg, 'youtube', yt, 'twitch', tw)), now())
  on conflict (id) do update set links = excluded.links, updated_at = now();
end;
$$;

-- заявка на город: координаты обязательны — по ним город стоит на карте
create or replace function public.register_city(p_name text, p_description text, p_x integer, p_z integer)
returns uuid
language plpgsql
security definer set search_path = public, private
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_id uuid;
  me text;
begin
  if not private.me_active() then raise exception 'forbidden'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 32 then raise exception 'bad city name'; end if;
  if p_x is null or p_z is null or abs(p_x) > 30000000 or abs(p_z) > 30000000 then raise exception 'bad coords'; end if;
  if exists (select 1 from public.cities where mayor_id = auth.uid() and status = 'pending') then
    raise exception 'city pending';
  end if;
  if exists (select 1 from public.cities where lower(name) = lower(v_name) and status <> 'rejected') then
    raise exception 'city taken';
  end if;
  insert into public.cities (name, description, mayor_id, x, z)
  values (v_name, nullif(left(trim(coalesce(p_description, '')), 500), ''), auth.uid(), p_x, p_z)
  returning id into v_id;
  select nickname into me from public.profiles where id = auth.uid();
  perform private.tg_to_admins(
    format(E'🏙 <b>Заявка на город «%s»</b>\nОт: %s\nКоординаты: %s %s', private.tg_esc(v_name), private.tg_esc(me), p_x, p_z),
    'Открыть', 'https://dreamworld-mc.github.io/app/admin?tab=cities');
  return v_id;
end;
$$;

-- координаты нельзя стереть
create or replace function public.update_city(p_id uuid, p jsonb)
returns void
language plpgsql
security definer set search_path = public, private
as $$
declare
  c public.cities;
  staff boolean := public.is_staff();
  v_name text;
begin
  select * into c from public.cities where id = p_id;
  if c.id is null or not (staff or c.mayor_id = auth.uid()) then raise exception 'forbidden'; end if;
  if p ? 'name' then
    if not staff then raise exception 'forbidden'; end if;
    v_name := regexp_replace(trim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
    if char_length(v_name) < 2 or char_length(v_name) > 32 then raise exception 'bad city name'; end if;
    if exists (select 1 from public.cities where lower(name) = lower(v_name) and status <> 'rejected' and id <> p_id) then
      raise exception 'city taken';
    end if;
  end if;
  if (p ? 'x' and (p ->> 'x') is null) or (p ? 'z' and (p ->> 'z') is null) then raise exception 'bad coords'; end if;
  if p ? 'mayor' and not staff then raise exception 'forbidden'; end if;
  update public.cities
     set name = coalesce(v_name, name),
         description = case when p ? 'description' then nullif(left(trim(coalesce(p ->> 'description', '')), 500), '') else description end,
         x = case when p ? 'x' then (p ->> 'x')::integer else x end,
         z = case when p ? 'z' then (p ->> 'z')::integer else z end,
         station = case when p ? 'station' and staff then nullif(left(trim(coalesce(p ->> 'station', '')), 40), '') else station end,
         mayor_id = case when p ? 'mayor' then (select id from public.profiles where lower(nickname) = lower(trim(p ->> 'mayor'))) else mayor_id end
   where id = p_id;
  if p ? 'mayor' then
    update public.profiles set city_id = p_id
     where id = (select mayor_id from public.cities where id = p_id) and c.status = 'approved';
  end if;
end;
$$;

-- список городов + ники жителей (профили и так публичные)
create or replace function public.cities_list()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'name', c.name, 'description', c.description, 'status', c.status,
           'reject_reason', case when c.mayor_id = auth.uid() or public.is_staff() then c.reject_reason end,
           'x', c.x, 'z', c.z, 'station', c.station, 'created_at', c.created_at,
           'mayor', (select nickname from public.profiles where id = c.mayor_id),
           'is_mine', c.mayor_id = auth.uid(),
           'residents', (select count(*) from public.profiles pr where pr.city_id = c.id and pr.status = 'approved'),
           'people', coalesce((select jsonb_agg(nickname order by pr.id = c.mayor_id desc, lower(nickname))
                                 from (select * from public.profiles pr where pr.city_id = c.id and pr.status = 'approved'
                                        order by pr.id = c.mayor_id desc, lower(pr.nickname) limit 40) pr), '[]'::jsonb))
         order by c.status = 'approved', lower(c.name)), '[]'::jsonb)
    from public.cities c
   where c.status = 'approved' or c.mayor_id = auth.uid() or public.is_staff();
$$;
