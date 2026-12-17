-- PulseChat: confirmations de lecture individuelles par message et par membre.
-- À exécuter dans Supabase SQL Editor avant le déploiement du code client correspondant.

create table if not exists public.message_reads (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists idx_message_reads_user_read_at
  on public.message_reads (user_id, read_at desc);

alter table public.message_reads enable row level security;

drop policy if exists "message_reads_select_conversation_members" on public.message_reads;
create policy "message_reads_select_conversation_members"
on public.message_reads
for select
to authenticated
using (
  exists (
    select 1
    from public.messages m
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id
    where m.id = message_reads.message_id
      and cm.user_id = (select auth.uid())
  )
);

drop policy if exists "message_reads_insert_own_received" on public.message_reads;
create policy "message_reads_insert_own_received"
on public.message_reads
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.messages m
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id
    where m.id = message_reads.message_id
      and m.sender_id <> (select auth.uid())
      and cm.user_id = (select auth.uid())
  )
);

drop policy if exists "message_reads_update_own_received" on public.message_reads;
create policy "message_reads_update_own_received"
on public.message_reads
for update
to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.messages m
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id
    where m.id = message_reads.message_id
      and m.sender_id <> (select auth.uid())
      and cm.user_id = (select auth.uid())
  )
);

grant select, insert, update on public.message_reads to authenticated;

-- Activer les événements Realtime pour que les coches puissent se mettre à jour
-- sans recharger la discussion. Ne fait rien si la publication n'existe pas.
do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reads'
  ) then
    alter publication supabase_realtime add table public.message_reads;
  end if;
end
$$;
