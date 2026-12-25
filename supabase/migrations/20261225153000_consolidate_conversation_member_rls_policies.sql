-- Consolidate equivalent permissive policies without changing their access predicates.
drop policy if exists conversation_members_admin_delete on public.conversation_members;
drop policy if exists members_can_leave_deleted_groups on public.conversation_members;
create policy conversation_members_delete_combined
on public.conversation_members
for delete to authenticated
using (
  (
    user_id <> (select auth.uid())
    and (select private.is_group_admin(conversation_members.conversation_id))
    and not exists (
      select 1 from public.conversations c
      where c.id = conversation_members.conversation_id
        and c.created_by = conversation_members.user_id
    )
  )
  or
  (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_members.conversation_id
        and c.is_group = true
        and c.group_deleted_at is not null
    )
  )
);

drop policy if exists conversation_members_admin_update on public.conversation_members;
drop policy if exists conversation_members_update_own_row on public.conversation_members;
create policy conversation_members_update_combined
on public.conversation_members
for update to authenticated
using (
  (select private.is_group_admin(conversation_members.conversation_id))
  or user_id = (select auth.uid())
)
with check (
  (select private.is_group_admin(conversation_members.conversation_id))
  or user_id = (select auth.uid())
);
