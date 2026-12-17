-- PulseChat: photo, suppression visible, verrouillage et transfert admin reserve au createur.
alter table public.conversations
  add column if not exists group_avatar_url text,
  add column if not exists group_deleted_at timestamptz,
  add column if not exists group_deleted_by uuid references public.profiles(id);

alter table public.conversations
  alter column group_settings set default '{"can_send_messages":true,"members_can_add":false,"require_admin_approval":false,"discussions_locked":false}'::jsonb;

update public.conversations
set group_settings = coalesce(group_settings, '{}'::jsonb) || '{"discussions_locked":false}'::jsonb
where is_group = true and not (group_settings ? 'discussions_locked');

-- Seul le createur peut promouvoir ou retrograder les administrateurs.
create or replace function private.guard_group_member_role()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_creator uuid;
begin
 if old.role is distinct from new.role then
   select created_by into v_creator from public.conversations where id=old.conversation_id and is_group=true;
   if v_creator is distinct from (select auth.uid()) then
     raise exception 'Seul le createur du groupe peut nommer ou retirer un administrateur';
   end if;
   if new.user_id = v_creator and new.role <> 'owner' then
     raise exception 'Le createur doit conserver le role proprietaire';
   end if;
   if new.user_id <> v_creator and new.role = 'owner' then
     raise exception 'Seul le createur conserve le role proprietaire';
   end if;
 end if;
 return new;
end;
$$;

create or replace function private.guard_group_deletion()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.is_group and old.group_deleted_at is distinct from new.group_deleted_at
    and old.created_by is distinct from (select auth.uid()) then
   raise exception 'Seul le createur du groupe peut supprimer le groupe';
 end if;
 if old.is_group and old.group_deleted_at is not null and new.group_deleted_at is null then
   raise exception 'Un groupe supprime ne peut pas etre restaure depuis cette interface';
 end if;
 return new;
end;
$$;
drop trigger if exists trg_guard_group_deletion on public.conversations;
create trigger trg_guard_group_deletion before update on public.conversations
for each row execute function private.guard_group_deletion();

-- Photo de groupe dans le bucket public avatars, dans le dossier personnel du createur.
insert into storage.buckets (id,name,public)
values ('avatars','avatars',true)
on conflict (id) do update set public=true;

drop policy if exists "PulseChat group avatar upload" on storage.objects;
create policy "PulseChat group avatar upload" on storage.objects
for insert to authenticated
with check (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists "PulseChat group avatar update" on storage.objects;
create policy "PulseChat group avatar update" on storage.objects
for update to authenticated
using (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists "PulseChat group avatar public read" on storage.objects;
create policy "PulseChat group avatar public read" on storage.objects
for select to public using (bucket_id='avatars');

-- Les groupes supprimes ou verrouilles ne recoivent plus de messages de membres.
drop policy if exists messages_insert_member on public.messages;
create policy messages_insert_member on public.messages for insert to authenticated
with check(sender_id=(select auth.uid()) and exists(
 select 1 from public.conversation_members cm join public.conversations c on c.id=cm.conversation_id
 where cm.conversation_id=messages.conversation_id and cm.user_id=(select auth.uid())
 and c.group_deleted_at is null
 and not exists(select 1 from public.group_bans gb where gb.conversation_id=c.id and gb.user_id=(select auth.uid()))
 and (not c.is_group
   or (
     coalesce((c.group_settings->>'can_send_messages')::boolean,true)
     and not coalesce((c.group_settings->>'discussions_locked')::boolean,false)
   )
   or c.created_by=(select auth.uid())
   or cm.role in ('owner','admin'))
));
