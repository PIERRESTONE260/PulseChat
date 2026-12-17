-- Groupes PulseChat : création atomique et contrôle des membres.
create or replace function public.create_group_conversation(p_title text, p_member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user uuid := auth.uid();
    v_title text := btrim(coalesce(p_title, ''));
    v_id uuid;
    v_count integer;
begin
    if v_user is null then raise exception 'Authentification requise'; end if;
    if v_title = '' or char_length(v_title) > 60 then raise exception 'Le nom du groupe doit contenir entre 1 et 60 caractères'; end if;
    select count(distinct x) into v_count from unnest(coalesce(p_member_ids, '{}'::uuid[])) x where x is not null and x <> v_user;
    if v_count < 1 then raise exception 'Ajoutez au moins un ami'; end if;
    if v_count > 99 then raise exception 'Un groupe est limité à 100 participants'; end if;
    if exists (select 1 from unnest(coalesce(p_member_ids, '{}'::uuid[])) x left join public.profiles p on p.id = x where x is not null and x <> v_user and p.id is null) then
        raise exception 'Un ou plusieurs membres sont introuvables';
    end if;
    insert into public.conversations (direct_key, is_group, title, created_by, last_message_preview, last_message_at)
    values ('group_' || gen_random_uuid()::text, true, v_title, v_user, 'Groupe créé', now()) returning id into v_id;
    insert into public.conversation_members (conversation_id, user_id, role)
    values (v_id, v_user, 'admin');
    insert into public.conversation_members (conversation_id, user_id, role)
    select v_id, x, 'member' from (select distinct unnest(coalesce(p_member_ids, '{}'::uuid[])) as x) s where x is not null and x <> v_user;
    return v_id;
end;
$$;
revoke all on function public.create_group_conversation(text, uuid[]) from public;
grant execute on function public.create_group_conversation(text, uuid[]) to authenticated;

-- Demande une limite de stockage de 200 Mo pour le bucket chat-media.
-- Le fournisseur peut refuser cette valeur si le forfait du projet impose une limite inférieure.
do $$ begin
    update storage.buckets set file_size_limit = 209715200 where id = 'chat-media';
exception when others then
    raise notice 'Limite du bucket non modifiée : %', sqlerrm;
end $$;
