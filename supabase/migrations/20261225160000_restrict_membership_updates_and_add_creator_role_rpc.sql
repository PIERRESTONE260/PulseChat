-- Prevent members from promoting themselves by editing their own membership row.
revoke update on table public.conversation_members from public, anon, authenticated;
grant update (last_read_at, is_pinned, is_archived)
on table public.conversation_members to authenticated;

create or replace function public.set_group_member_role(
  p_conversation_id uuid,
  p_target_user_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $function$
declare
  v_actor uuid := auth.uid();
  v_creator uuid;
begin
  if v_actor is null then raise exception 'Authentification requise'; end if;
  if p_role not in ('admin', 'member') then raise exception 'Rôle invalide'; end if;
  if p_target_user_id is null or p_target_user_id = v_actor then raise exception 'Membre cible invalide'; end if;

  select c.created_by into v_creator
  from public.conversations c
  where c.id = p_conversation_id and c.is_group = true;
  if not found then raise exception 'Groupe introuvable'; end if;
  if v_creator <> v_actor then raise exception 'Seul le créateur du groupe peut gérer les administrateurs'; end if;
  if not exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = p_conversation_id and cm.user_id = p_target_user_id
  ) then raise exception 'Ce membre ne fait plus partie du groupe'; end if;

  update public.conversation_members set role = p_role
  where conversation_id = p_conversation_id and user_id = p_target_user_id;
end;
$function$;

revoke all on function public.set_group_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_group_member_role(uuid, uuid, text) to authenticated;
