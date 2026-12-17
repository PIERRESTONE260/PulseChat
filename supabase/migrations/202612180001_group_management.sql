-- PulseChat: paramètres, rôles et modération des groupes.
alter table public.conversations add column if not exists group_settings jsonb not null default '{"can_send_messages":true,"members_can_add":false,"require_admin_approval":false}'::jsonb;
alter table public.conversations add column if not exists group_rules text not null default '';

create table if not exists public.group_bans (
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 banned_by uuid not null references public.profiles(id),
 reason text not null,
 created_at timestamptz not null default now(),
 primary key(conversation_id,user_id)
);
create table if not exists public.group_moderation (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 target_user_id uuid not null references public.profiles(id) on delete cascade,
 moderator_id uuid not null references public.profiles(id),
 action text not null check(action in ('yellow_card','red_card','member_removed','member_banned','member_unbanned')),
 reason text not null,
 rule_reference text,
 created_at timestamptz not null default now()
);
create index if not exists idx_group_moderation_conversation on public.group_moderation(conversation_id,created_at desc);
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create or replace function private.is_group_admin(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.conversations c left join public.conversation_members cm on cm.conversation_id=c.id and cm.user_id=(select auth.uid())
 where c.id=p_conversation_id and c.is_group and (c.created_by=(select auth.uid()) or cm.role in ('owner','admin')));
$$;
revoke all on function private.is_group_admin(uuid) from public;
grant execute on function private.is_group_admin(uuid) to authenticated;

alter table public.group_bans enable row level security;
alter table public.group_moderation enable row level security;
drop policy if exists group_bans_select on public.group_bans;
create policy group_bans_select on public.group_bans for select to authenticated using(user_id=(select auth.uid()) or (select private.is_group_admin(conversation_id)));
drop policy if exists group_bans_insert on public.group_bans;
create policy group_bans_insert on public.group_bans for insert to authenticated with check(banned_by=(select auth.uid()) and (select private.is_group_admin(conversation_id)) and user_id<>(select auth.uid()));
drop policy if exists group_bans_delete on public.group_bans;
create policy group_bans_delete on public.group_bans for delete to authenticated using((select private.is_group_admin(conversation_id)));
drop policy if exists group_moderation_select on public.group_moderation;
create policy group_moderation_select on public.group_moderation for select to authenticated using(target_user_id=(select auth.uid()) or (select private.is_group_admin(conversation_id)));
drop policy if exists group_moderation_insert on public.group_moderation;
create policy group_moderation_insert on public.group_moderation for insert to authenticated with check(moderator_id=(select auth.uid()) and (select private.is_group_admin(conversation_id)) and target_user_id<>(select auth.uid()));
grant select,insert,delete on public.group_bans to authenticated;
grant select,insert on public.group_moderation to authenticated;

drop policy if exists conversations_update_auth on public.conversations;
create policy conversations_update_auth on public.conversations for update to authenticated
using((is_group and (select private.is_group_admin(id))) or (not is_group and exists(select 1 from public.conversation_members cm where cm.conversation_id=id and cm.user_id=(select auth.uid()))))
with check((is_group and (select private.is_group_admin(id))) or (not is_group and exists(select 1 from public.conversation_members cm where cm.conversation_id=id and cm.user_id=(select auth.uid()))));

drop policy if exists conversation_members_admin_delete on public.conversation_members;
create policy conversation_members_admin_delete on public.conversation_members for delete to authenticated
using(user_id<>(select auth.uid()) and (select private.is_group_admin(conversation_id)) and not exists(select 1 from public.conversations c where c.id=conversation_id and c.created_by=user_id));

drop policy if exists messages_insert_member on public.messages;
create policy messages_insert_member on public.messages for insert to authenticated
with check(sender_id=(select auth.uid()) and exists(
 select 1 from public.conversation_members cm join public.conversations c on c.id=cm.conversation_id
 where cm.conversation_id=messages.conversation_id and cm.user_id=(select auth.uid())
 and not exists(select 1 from public.group_bans gb where gb.conversation_id=c.id and gb.user_id=(select auth.uid()))
 and (not c.is_group or coalesce((c.group_settings->>'can_send_messages')::boolean,true) or c.created_by=(select auth.uid()) or cm.role in ('owner','admin'))
));


-- Les changements de rôle ne peuvent pas être auto-attribués par un membre.
create or replace function private.guard_group_member_role()
returns trigger language plpgsql security invoker set search_path=''
as $$
begin
 if old.role is distinct from new.role and not (select private.is_group_admin(old.conversation_id)) then
  raise exception 'Seul un administrateur peut modifier les rôles du groupe';
 end if;
 return new;
end;
$$;
drop trigger if exists trg_guard_group_member_role on public.conversation_members;
create trigger trg_guard_group_member_role before update on public.conversation_members
for each row execute function private.guard_group_member_role();

drop policy if exists conversation_members_admin_update on public.conversation_members;
create policy conversation_members_admin_update on public.conversation_members
for update to authenticated
using ((select private.is_group_admin(conversation_id)))
with check ((select private.is_group_admin(conversation_id)));
