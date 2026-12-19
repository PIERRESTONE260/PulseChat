-- Secure, working phonebook discovery for Settings and the Contacts tab.
-- Replace the retired RPC signature safely.
drop function if exists public.find_contacts_on_pulsechat(text[]);

-- Only returns profiles matching numbers explicitly supplied by the signed-in user.

create or replace function public.find_contacts_on_pulsechat(phone_digits text[])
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
    select distinct
      regexp_replace(regexp_replace(coalesce(d, ''), '\\D', '', 'g'), '^0+', '') as digits
    from unnest(coalesce(phone_digits, '{}'::text[])) as d
    where char_length(regexp_replace(regexp_replace(coalesce(d, ''), '\\D', '', 'g'), '^0+', '')) >= 8
  ), matched as (
    select distinct on (w.digits)
      w.digits,
      p.id,
      p.full_name,
      p.username,
      p.avatar_url,
      p.bio,
      p.last_seen,
      p.created_at
    from wanted w
    join public.profile_phones pp
      on right(regexp_replace(coalesce(pp.phone_e164, ''), '\\D', '', 'g'), char_length(w.digits)) = w.digits
    join public.profiles p on p.id = pp.user_id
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

  -- Keep the same private directory in sync so the Contacts tab sees these users too.
  insert into public.status_contacts (viewer_id, publisher_id)
  select uid, pp.user_id
  from public.profile_phones pp
  join unnest(coalesce(phone_digits, '{}'::text[])) raw(value)
    on char_length(regexp_replace(regexp_replace(coalesce(raw.value, ''), '\\D', '', 'g'), '^0+', '')) >= 8
   and right(
     regexp_replace(coalesce(pp.phone_e164, ''), '\\D', '', 'g'),
     char_length(regexp_replace(regexp_replace(coalesce(raw.value, ''), '\\D', '', 'g'), '^0+', ''))
   ) = regexp_replace(regexp_replace(coalesce(raw.value, ''), '\\D', '', 'g'), '^0+', '')
  where pp.user_id <> uid
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = uid and b.blocked_id = pp.user_id)
         or (b.blocker_id = pp.user_id and b.blocked_id = uid)
    )
  on conflict do nothing;
end;
$function$;

revoke all on function public.find_contacts_on_pulsechat(text[]) from public, anon;
grant execute on function public.find_contacts_on_pulsechat(text[]) to authenticated;
