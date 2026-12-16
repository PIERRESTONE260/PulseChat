-- PulseChat: bibliothèque de GIF personnels créés par les utilisateurs.
create table if not exists public.user_gifs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Mon GIF',
  media_url text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_gifs_owner_created
  on public.user_gifs(owner_id, created_at desc);

alter table public.user_gifs enable row level security;

drop policy if exists "Lire ses propres GIF" on public.user_gifs;
create policy "Lire ses propres GIF"
  on public.user_gifs for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Créer ses propres GIF" on public.user_gifs;
create policy "Créer ses propres GIF"
  on public.user_gifs for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Supprimer ses propres GIF" on public.user_gifs;
create policy "Supprimer ses propres GIF"
  on public.user_gifs for delete to authenticated
  using (owner_id = auth.uid());

grant select, insert, delete on public.user_gifs to authenticated;
