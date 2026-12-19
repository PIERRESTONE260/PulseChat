-- Ensure every new signup persists its verified phone in the private phone index,
-- even when email confirmation means Supabase Auth returns no active session.

create or replace function public.sync_profile_phone_from_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_phone_e164 text := nullif(btrim(coalesce(new.raw_user_meta_data->>'phone_e164', '')), '');
  v_country_code text := nullif(btrim(coalesce(new.raw_user_meta_data->>'country_code', '')), '');
  v_phone_number text := nullif(btrim(coalesce(new.raw_user_meta_data->>'phone_number', '')), '');
begin
  if v_phone_e164 is not null then
    insert into public.profile_phones (user_id, country_code, phone_number, phone_e164, updated_at)
    values (new.id, v_country_code, v_phone_number, v_phone_e164, now())
    on conflict (user_id) do update set
      country_code = excluded.country_code,
      phone_number = excluded.phone_number,
      phone_e164 = excluded.phone_e164,
      updated_at = now();
  end if;
  return new;
end;
$function$;

drop trigger if exists on_auth_user_phone_indexed on auth.users;
create trigger on_auth_user_phone_indexed
after insert or update of raw_user_meta_data on auth.users
for each row
execute function public.sync_profile_phone_from_auth_user();

-- Backfill accounts created before this trigger existed.
insert into public.profile_phones (user_id, country_code, phone_number, phone_e164, updated_at)
select
  au.id,
  nullif(btrim(au.raw_user_meta_data->>'country_code'), ''),
  nullif(btrim(au.raw_user_meta_data->>'phone_number'), ''),
  nullif(btrim(au.raw_user_meta_data->>'phone_e164'), ''),
  now()
from auth.users au
where nullif(btrim(au.raw_user_meta_data->>'phone_e164'), '') is not null
on conflict (user_id) do update set
  country_code = excluded.country_code,
  phone_number = excluded.phone_number,
  phone_e164 = excluded.phone_e164,
  updated_at = now();
