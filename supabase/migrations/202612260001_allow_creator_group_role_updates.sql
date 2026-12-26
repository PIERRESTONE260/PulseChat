-- Autorise le créateur à changer le rôle d'un membre, sans ouvrir les autres colonnes.
-- Les préférences personnelles restent modifiables selon les règles existantes.
create or replace function public.protect_member_updates()
returns trigger
language plpgsql
set search_path = public
as $function$
declare
  v_actor uuid := auth.uid();
  v_creator uuid;
begin
  if v_actor is null then
    return new;
  end if;

  -- Les préférences personnelles restent modifiables par leur propriétaire.
  -- Le rôle est la seule exception, réservée au créateur du groupe.
  if old.role is distinct from new.role then
    if (to_jsonb(new) - 'last_read_at' - 'is_pinned' - 'is_archived' - 'deleted_at' - 'role')
       is distinct from
       (to_jsonb(old) - 'last_read_at' - 'is_pinned' - 'is_archived' - 'deleted_at' - 'role') then
      raise exception 'Seules vos préférences de conversation peuvent être modifiées.';
    end if;

    select c.created_by into v_creator
    from public.conversations c
    where c.id = old.conversation_id and c.is_group = true;

    if v_creator is null or v_actor <> v_creator then
      raise exception 'Seul le créateur du groupe peut modifier les rôles.';
    end if;

    if new.user_id = v_creator and new.role <> 'owner' then
      raise exception 'Le créateur doit conserver le rôle propriétaire.';
    end if;

    if new.user_id <> v_creator and new.role = 'owner' then
      raise exception 'Seul le créateur peut conserver le rôle propriétaire.';
    end if;

    return new;
  end if;

  if (to_jsonb(new) - 'last_read_at' - 'is_pinned' - 'is_archived' - 'deleted_at')
     is distinct from
     (to_jsonb(old) - 'last_read_at' - 'is_pinned' - 'is_archived' - 'deleted_at') then
    raise exception 'Seules vos préférences de conversation peuvent être modifiées.';
  end if;

  return new;
end;
$function$;
