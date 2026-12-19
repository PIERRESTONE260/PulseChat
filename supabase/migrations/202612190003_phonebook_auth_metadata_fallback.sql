-- Include phone numbers stored at signup in auth metadata as well as the phonebook table.
-- Some older accounts were created before profile_phones was populated.

drop function if exists public.find_contacts_on_pulsechat(text[]);

create function public.find_contacts_on_pulsechat(phone_digits text[])
returns table (
  matched_digits text,
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  bio text,
  last_seen timestamptz,
  created_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Utilisateur non authentifié';
  end if;
  if phone_digits is not null and cardinality(phone_digits) > 500 then
    raise exception 'Trop de numéros à la fois (500 maximum).';
  end if;

  return query
  with wanted as (
    select distinct regexp_replace(regexp_replace(coalesce(d, ''), '\D', '', 'g'), '^0+', '') as digits
    from unnest(coalesce(phone_digits, '{}'::text[])) as d
    where char_length(regexp_replace(regexp_replace(coalesce(d, ''), '\D', '', 'g'), '^0+', '')) >= 8
  ),
  phone_sources as (
    select pp.user_id, pp.phone_e164 as phone_value from public.profile_phones pp
    union all
    select p.id, p.phone_e164 from public.profiles p where nullif(p.phone_e164, '') is not null
    union all
    select au.id, au.raw_user_meta_data->>'phone_e164'
    from auth.users au
    where nullif(au.raw_user_meta_data->>'phone_e164', '') is not null
    union all
    select au.id, au.phone from auth.users au where nullif(au.phone, '') is not null
  ),
  matched as (
    select distinct on (w.digits)
      w.digits, p.id, p.full_name, p.username, p.avatar_url, p.bio, p.last_seen, p.created_at
    from wanted w
    join phone_sources ps
      on right(regexp_replace(coalesce(ps.phone_value, ''), '\D', '', 'g'), char_length(w.digits)) = w.digits
    join public.profiles p on p.id = ps.user_id
    where p.id <> uid
      and not exists (
        select 1 from public.blocked_users b
        where (b.blocker_id = uid and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = uid)
      )
    order by w.digits, p.created_at asc
  )
  select m.digits, m.id, m.full_name, m.username, m.avatar_url, m.bio, m.last_seen, m.created_at
  from matched m;

  with phone_sources as (
    select pp.user_id, pp.phone_e164 as phone_value from public.profile_phones pp
    union all
    select p.id, p.phone_e164 from public.profiles p where nullif(p.phone_e164, '') is not null
    union all
    select au.id, au.raw_user_meta_data->>'phone_e164'
    from auth.users au
    where nullif(au.raw_user_meta_data->>'phone_e164', '') is not null
    union all
    select au.id, au.phone from auth.users au where nullif(au.phone, '') is not null
  ),
  wanted as (
    select distinct regexp_replace(regexp_replace(coalesce(d, ''), '\D', '', 'g'), '^0+', '') as digits
    from unnest(coalesce(phone_digits, '{}'::text[])) as d
    where char_length(regexp_replace(regexp_replace(coalesce(d, ''), '\D', '', 'g'), '^0+', '')) >= 8
  )
  insert into public.status_contacts (viewer_id, publisher_id)
  select distinct uid, ps.user_id
  from wanted w
  join phone_sources ps
    on right(regexp_replace(coalesce(ps.phone_value, ''), '\D', '', 'g'), char_length(w.digits)) = w.digits
  where ps.user_id <> uid
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = uid and b.blocked_id = ps.user_id)
         or (b.blocker_id = ps.user_id and b.blocked_id = uid)
    )
  on conflict do nothing;
end;
$function$;

revoke all on function public.find_contacts_on_pulsechat(text[]) from public, anon;
grant execute on function public.find_contacts_on_pulsechat(text[]) to authenticated;

-- Keep status discovery consistent with the same verified phone sources.
create or replace function public.sync_status_contacts(phone_digits text[])
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Utilisateur non authentifié'; end if;
  if phone_digits is not null and cardinality(phone_digits) > 500 then
    raise exception 'Trop de numéros à la fois (500 maximum).';
  end if;

  delete from public.status_contacts where viewer_id = uid;
  if phone_digits is null or cardinality(phone_digits) = 0 then return; end if;

  with phone_sources as (
    select pp.user_id, pp.phone_e164 as phone_value from public.profile_phones pp
    union all
    select p.id, p.phone_e164 from public.profiles p where nullif(p.phone_e164, '') is not null
    union all
    select au.id, au.raw_user_meta_data->>'phone_e164'
    from auth.users au
    where nullif(au.raw_user_meta_data->>'phone_e164', '') is not null
    union all
    select au.id, au.phone from auth.users au where nullif(au.phone, '') is not null
  ),
  wanted as (
    select distinct regexp_replace(regexp_replace(coalesce(d, ''), '\D', '', 'g'), '^0+', '') as digits
    from unnest(phone_digits) as d
    where char_length(regexp_replace(regexp_replace(coalesce(d, ''), '\D', '', 'g'), '^0+', '')) >= 8
  )
  insert into public.status_contacts (viewer_id, publisher_id)
  select distinct uid, ps.user_id
  from wanted w
  join phone_sources ps
    on right(regexp_replace(coalesce(ps.phone_value, ''), '\D', '', 'g'), char_length(w.digits)) = w.digits
  where ps.user_id <> uid
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = uid and b.blocked_id = ps.user_id)
         or (b.blocker_id = ps.user_id and b.blocked_id = uid)
    )
  on conflict do nothing;
end;
$function$;

revoke all on function public.sync_status_contacts(text[]) from public, anon;
grant execute on function public.sync_status_contacts(text[]) to authenticated;
