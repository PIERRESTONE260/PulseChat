-- ============================================================================
-- PULSECHAT — SCHÉMA SQL COMPLET V2 (IDEMPOTENT & COMPATIBLE EXISTANT)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLE PROFILES (UTILISATEURS & PRÉSENCE)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  full_name text not null default 'Utilisateur',
  avatar_url text,
  bio text default '',
  country_code text,
  phone_number text,
  phone_e164 text,
  last_seen timestamptz default now(),
  is_online boolean default false,
  show_online_status boolean default true,
  show_read_receipts boolean default true,
  disappearing_ttl_seconds integer,
  app_lock_enabled boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists full_name text not null default 'Utilisateur';
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists bio text default '';
alter table public.profiles add column if not exists country_code text;
alter table public.profiles add column if not exists phone_number text;
alter table public.profiles add column if not exists phone_e164 text;
alter table public.profiles add column if not exists last_seen timestamptz default now();
alter table public.profiles add column if not exists is_online boolean default false;
alter table public.profiles add column if not exists show_online_status boolean default true;
alter table public.profiles add column if not exists show_read_receipts boolean default true;
alter table public.profiles add column if not exists disappearing_ttl_seconds integer;
alter table public.profiles add column if not exists app_lock_enabled boolean default false;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_profiles_username on public.profiles (username);
create index if not exists idx_profiles_phone_e164 on public.profiles (phone_e164);
create index if not exists idx_profiles_last_seen on public.profiles (last_seen desc);

-- Création automatique du profil à l'inscription dans auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_base_username text;
  v_final_username text;
  v_full_name text;
begin
  v_full_name := coalesce(
    nullif(btrim(v_meta->>'full_name'), ''),
    nullif(btrim(v_meta->>'name'), ''),
    split_part(coalesce(new.email, 'user@pulsechat.local'), '@', 1)
  );

  v_base_username := regexp_replace(
    lower(coalesce(
      nullif(btrim(v_meta->>'username'), ''),
      split_part(coalesce(new.email, 'user_' || left(new.id::text, 8)), '@', 1)
    )),
    '[^a-z0-9_]',
    '',
    'g'
  );

  if v_base_username = '' or char_length(v_base_username) < 3 then
    v_base_username := 'user_' || replace(left(new.id::text, 8), '-', '');
  end if;

  v_final_username := v_base_username;
  if exists (select 1 from public.profiles where username = v_final_username and id <> new.id) then
    v_final_username := v_base_username || '_' || substr(md5(new.id::text), 1, 4);
  end if;

  insert into public.profiles (
    id,
    username,
    full_name,
    avatar_url,
    bio,
    country_code,
    phone_number,
    phone_e164,
    last_seen,
    created_at,
    updated_at
  )
  values (
    new.id,
    v_final_username,
    v_full_name,
    nullif(btrim(v_meta->>'avatar_url'), ''),
    coalesce(v_meta->>'bio', ''),
    nullif(btrim(v_meta->>'country_code'), ''),
    nullif(btrim(v_meta->>'phone_number'), ''),
    nullif(btrim(v_meta->>'phone_e164'), ''),
    now(),
    now(),
    now()
  )
  on conflict (id) do update set
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    phone_e164 = coalesce(excluded.phone_e164, public.profiles.phone_e164),
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. CONTACTS, DEMANDES DE CONNEXION & BLOCAGES
-- ----------------------------------------------------------------------------
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  contact_user_id uuid references public.profiles(id) on delete set null,
  phone_e164 text not null,
  display_name text,
  is_registered boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_id, phone_e164)
);

create index if not exists idx_contacts_owner on public.contacts (owner_id);
create index if not exists idx_contacts_phone on public.contacts (phone_e164);

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sender_id, receiver_id),
  check (sender_id <> receiver_id)
);

create index if not exists idx_friend_requests_receiver on public.friend_requests (receiver_id, status);

create table if not exists public.blocked_users (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ----------------------------------------------------------------------------
-- 3. CONVERSATIONS & MEMBRES (COMPATIBLE direct_key + conversation_members)
-- ----------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  direct_key text unique,
  is_group boolean not null default false,
  title text,
  created_by uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_message_preview text default 'Nouvelle conversation',
  disappearing_seconds integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conversations add column if not exists direct_key text;
alter table public.conversations add column if not exists is_group boolean not null default false;
alter table public.conversations add column if not exists title text;
alter table public.conversations add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.conversations add column if not exists last_message_at timestamptz not null default now();
alter table public.conversations add column if not exists last_message_preview text default 'Nouvelle conversation';
alter table public.conversations add column if not exists disappearing_seconds integer;
alter table public.conversations add column if not exists created_at timestamptz not null default now();
alter table public.conversations add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_conversations_direct_key_unique
  on public.conversations (direct_key)
  where direct_key is not null;

create index if not exists idx_conversations_last_message_at
  on public.conversations (last_message_at desc);

create or replace function public.ensure_conversation_direct_key()
returns trigger
language plpgsql
as $$
begin
  if new.direct_key is null or btrim(new.direct_key) = '' then
    new.direct_key := 'conv_' || gen_random_uuid()::text;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ensure_conversation_direct_key on public.conversations;
create trigger trg_ensure_conversation_direct_key
before insert on public.conversations
for each row
execute function public.ensure_conversation_direct_key();

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member',
  is_pinned boolean not null default false,
  is_archived boolean not null default false,
  deleted_at timestamptz,
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_members add column if not exists role text not null default 'member';
alter table public.conversation_members add column if not exists is_pinned boolean not null default false;
alter table public.conversation_members add column if not exists is_archived boolean not null default false;
alter table public.conversation_members add column if not exists deleted_at timestamptz;
alter table public.conversation_members add column if not exists last_read_at timestamptz not null default now();
alter table public.conversation_members add column if not exists joined_at timestamptz not null default now();

create index if not exists idx_conv_members_user on public.conversation_members (user_id, conversation_id);
create index if not exists idx_conv_members_conv on public.conversation_members (conversation_id);

-- Fonction RPC sécurisée : récupère ou crée une conversation directe 1-à-1
create or replace function public.get_or_create_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_conv_id uuid;
  v_direct_key text;
begin
  if v_me is null then
    raise exception 'Utilisateur non authentifié';
  end if;

  if target_user_id is null or target_user_id = v_me then
    raise exception 'Cible de conversation invalide';
  end if;

  if exists (
    select 1 from public.blocked_users
    where (blocker_id = v_me and blocked_id = target_user_id)
       or (blocker_id = target_user_id and blocked_id = v_me)
  ) then
    raise exception 'Communication impossible entre ces utilisateurs';
  end if;

  if v_me::text < target_user_id::text then
    v_direct_key := v_me::text || ':' || target_user_id::text;
  else
    v_direct_key := target_user_id::text || ':' || v_me::text;
  end if;

  select id
  into v_conv_id
  from public.conversations
  where direct_key = v_direct_key
  limit 1;

  if v_conv_id is null then
    select cm1.conversation_id
    into v_conv_id
    from public.conversation_members cm1
    join public.conversation_members cm2
      on cm1.conversation_id = cm2.conversation_id
    where cm1.user_id = v_me
      and cm2.user_id = target_user_id
    limit 1;
  end if;

  if v_conv_id is not null then
    update public.conversation_members
    set deleted_at = null
    where conversation_id = v_conv_id
      and user_id in (v_me, target_user_id);

    return v_conv_id;
  end if;

  insert into public.conversations (
    direct_key,
    is_group,
    created_by,
    last_message_at,
    last_message_preview
  )
  values (
    v_direct_key,
    false,
    v_me,
    now(),
    'Nouvelle conversation'
  )
  on conflict (direct_key) do update
    set last_message_at = coalesce(public.conversations.last_message_at, excluded.last_message_at)
  returning id into v_conv_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values
    (v_conv_id, v_me, 'member'),
    (v_conv_id, target_user_id, 'member')
  on conflict (conversation_id, user_id) do update
    set deleted_at = null;

  return v_conv_id;
end;
$$;

grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. MESSAGES, MÉDIAS / AUDIOS & RÉACTIONS
-- ----------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text,
  message_type text not null default 'text',
  media_url text,
  media_path text,
  media_mime_type text,
  media_size bigint,
  audio_duration_sec numeric(10, 2),
  waveform_data jsonb,
  reply_to_id uuid references public.messages(id) on delete set null,
  is_delivered boolean not null default false,
  is_read boolean not null default false,
  delivered_at timestamptz,
  read_at timestamptz,
  edited_at timestamptz,
  deleted_for_everyone boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists content text;
alter table public.messages add column if not exists message_type text not null default 'text';
alter table public.messages add column if not exists media_url text;
alter table public.messages add column if not exists media_path text;
alter table public.messages add column if not exists media_mime_type text;
alter table public.messages add column if not exists media_size bigint;
alter table public.messages add column if not exists audio_duration_sec numeric(10, 2);
alter table public.messages add column if not exists waveform_data jsonb;
alter table public.messages add column if not exists reply_to_id uuid references public.messages(id) on delete set null;
alter table public.messages add column if not exists is_delivered boolean not null default false;
alter table public.messages add column if not exists is_read boolean not null default false;
alter table public.messages add column if not exists delivered_at timestamptz;
alter table public.messages add column if not exists read_at timestamptz;
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_for_everyone boolean not null default false;
alter table public.messages add column if not exists expires_at timestamptz;
alter table public.messages add column if not exists created_at timestamptz not null default now();

create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at asc);
create index if not exists idx_messages_unread on public.messages (conversation_id, is_read) where is_read = false;
create index if not exists idx_messages_expires_at on public.messages (expires_at) where expires_at is not null;

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

-- Synchronisation automatique de last_message_at / last_message_preview sur conversations
create or replace function public.sync_conversation_on_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview text;
  v_ttl integer;
begin
  if new.expires_at is null then
    select disappearing_seconds into v_ttl
    from public.conversations
    where id = new.conversation_id;

    if v_ttl is not null and v_ttl > 0 then
      new.expires_at := coalesce(new.created_at, now()) + make_interval(secs => v_ttl);
    end if;
  end if;

  if coalesce(new.deleted_for_everyone, false) then
    v_preview := 'Message supprimé';
  elsif new.message_type = 'audio' then
    v_preview := 'Message vocal';
  elsif new.message_type = 'image' or new.message_type = 'gif' then
    v_preview := coalesce(nullif(btrim(new.content), ''), 'Photo');
  elsif new.message_type = 'video' then
    v_preview := coalesce(nullif(btrim(new.content), ''), 'Vidéo');
  elsif new.message_type = 'file' or new.message_type = 'document' then
    v_preview := coalesce(nullif(btrim(new.content), ''), 'Fichier');
  else
    v_preview := left(coalesce(nullif(btrim(new.content), ''), 'Nouveau message'), 120);
  end if;

  update public.conversations
  set
    last_message_at = coalesce(new.created_at, now()),
    last_message_preview = v_preview,
    updated_at = now()
  where id = new.conversation_id;

  return new;
end;
$$;

drop trigger if exists trg_sync_conversation_on_new_message on public.messages;
create trigger trg_sync_conversation_on_new_message
before insert on public.messages
for each row
execute function public.sync_conversation_on_new_message();

-- ----------------------------------------------------------------------------
-- 5. MODULE STATUTS / MOMENTS (24H, SONDAGES, VUES, RÉACTIONS, ARCHIVES)
-- ----------------------------------------------------------------------------
create table if not exists public.statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status_type text not null default 'text' check (status_type in ('text', 'image', 'video', 'audio', 'poll')),
  caption text,
  media_url text,
  media_path text,
  duration_sec integer,
  bg_style text,
  font_style text,
  privacy_mode text not null default 'contacts' check (privacy_mode in ('contacts', 'custom_allow', 'custom_exclude')),
  allowed_user_ids uuid[] default '{}',
  excluded_user_ids uuid[] default '{}',
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists idx_statuses_user_created on public.statuses (user_id, created_at desc);
create index if not exists idx_statuses_expires on public.statuses (expires_at);

create table if not exists public.status_views (
  status_id uuid not null references public.statuses(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);

create table if not exists public.status_reactions (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null references public.statuses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (status_id, user_id, emoji)
);

create table if not exists public.status_polls (
  id uuid primary key default gen_random_uuid(),
  status_id uuid not null unique references public.statuses(id) on delete cascade,
  question text not null,
  closes_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.status_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.status_polls(id) on delete cascade,
  label text not null,
  position integer not null default 0
);

create table if not exists public.status_poll_votes (
  poll_id uuid not null references public.status_polls(id) on delete cascade,
  option_id uuid not null references public.status_poll_options(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  voted_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create table if not exists public.status_archives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  original_status_id uuid,
  status_type text not null,
  caption text,
  media_url text,
  media_path text,
  archived_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 6. NOTIFICATIONS
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  category text not null default 'message',
  title text not null,
  body text,
  data jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications (user_id, is_read, created_at desc);

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) & POLITIQUES
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.contacts enable row level security;
alter table public.friend_requests enable row level security;
alter table public.blocked_users enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.statuses enable row level security;
alter table public.status_views enable row level security;
alter table public.status_reactions enable row level security;
alter table public.status_polls enable row level security;
alter table public.status_poll_options enable row level security;
alter table public.status_poll_votes enable row level security;
alter table public.status_archives enable row level security;
alter table public.notifications enable row level security;

-- Profiles
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
on public.profiles for select
to authenticated
using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles for insert
to authenticated
with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- Contacts
drop policy if exists "contacts_own_all" on public.contacts;
create policy "contacts_own_all"
on public.contacts for all
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

-- Friend requests
drop policy if exists "friend_requests_select_involved" on public.friend_requests;
create policy "friend_requests_select_involved"
on public.friend_requests for select
to authenticated
using (sender_id = auth.uid() or receiver_id = auth.uid());

drop policy if exists "friend_requests_insert_sender" on public.friend_requests;
create policy "friend_requests_insert_sender"
on public.friend_requests for insert
to authenticated
with check (sender_id = auth.uid());

drop policy if exists "friend_requests_update_involved" on public.friend_requests;
create policy "friend_requests_update_involved"
on public.friend_requests for update
to authenticated
using (sender_id = auth.uid() or receiver_id = auth.uid());

-- Blocked users
drop policy if exists "blocked_users_own" on public.blocked_users;
create policy "blocked_users_own"
on public.blocked_users for all
to authenticated
using (blocker_id = auth.uid())
with check (blocker_id = auth.uid());

-- Conversations
drop policy if exists "conversations_select_auth" on public.conversations;
create policy "conversations_select_auth"
on public.conversations for select
to authenticated
using (
  exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = id and cm.user_id = auth.uid()
  )
  or created_by = auth.uid()
);

drop policy if exists "conversations_insert_auth" on public.conversations;
create policy "conversations_insert_auth"
on public.conversations for insert
to authenticated
with check (true);

drop policy if exists "conversations_update_auth" on public.conversations;
create policy "conversations_update_auth"
on public.conversations for update
to authenticated
using (
  exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = id and cm.user_id = auth.uid()
  )
);

-- Conversation members
drop policy if exists "conversation_members_select_auth" on public.conversation_members;
create policy "conversation_members_select_auth"
on public.conversation_members for select
to authenticated
using (true);

drop policy if exists "conversation_members_insert_auth" on public.conversation_members;
create policy "conversation_members_insert_auth"
on public.conversation_members for insert
to authenticated
with check (true);

drop policy if exists "conversation_members_update_own" on public.conversation_members;
create policy "conversation_members_update_own"
on public.conversation_members for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Messages
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member"
on public.messages for select
to authenticated
using (
  exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = conversation_id and cm.user_id = auth.uid()
  )
);

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member"
on public.messages for insert
to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = conversation_id and cm.user_id = auth.uid()
  )
);

drop policy if exists "messages_update_member" on public.messages;
create policy "messages_update_member"
on public.messages for update
to authenticated
using (
  exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = conversation_id and cm.user_id = auth.uid()
  )
);

drop policy if exists "messages_delete_sender" on public.messages;
create policy "messages_delete_sender"
on public.messages for delete
to authenticated
using (sender_id = auth.uid());

-- Message reactions
drop policy if exists "message_reactions_all_auth" on public.message_reactions;
create policy "message_reactions_all_auth"
on public.message_reactions for all
to authenticated
using (true)
with check (user_id = auth.uid());

-- Statuses & sub-tables
drop policy if exists "statuses_select_active" on public.statuses;
create policy "statuses_select_active"
on public.statuses for select
to authenticated
using (
  user_id = auth.uid()
  or (
    expires_at > now()
    and not (auth.uid() = any(coalesce(excluded_user_ids, '{}'::uuid[])))
    and (
      privacy_mode <> 'custom_allow'
      or auth.uid() = any(coalesce(allowed_user_ids, '{}'::uuid[]))
    )
  )
);

drop policy if exists "statuses_insert_own" on public.statuses;
create policy "statuses_insert_own"
on public.statuses for insert
to authenticated
with check (user_id = auth.uid());

drop policy if exists "statuses_update_own" on public.statuses;
create policy "statuses_update_own"
on public.statuses for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "statuses_delete_own" on public.statuses;
create policy "statuses_delete_own"
on public.statuses for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists "status_views_auth" on public.status_views;
create policy "status_views_auth"
on public.status_views for all
to authenticated
using (true)
with check (viewer_id = auth.uid());

drop policy if exists "status_reactions_auth" on public.status_reactions;
create policy "status_reactions_auth"
on public.status_reactions for all
to authenticated
using (true)
with check (user_id = auth.uid());

drop policy if exists "status_polls_auth" on public.status_polls;
create policy "status_polls_auth"
on public.status_polls for all
to authenticated
using (true)
with check (true);

drop policy if exists "status_poll_options_auth" on public.status_poll_options;
create policy "status_poll_options_auth"
on public.status_poll_options for all
to authenticated
using (true)
with check (true);

drop policy if exists "status_poll_votes_auth" on public.status_poll_votes;
create policy "status_poll_votes_auth"
on public.status_poll_votes for all
to authenticated
using (true)
with check (user_id = auth.uid());

drop policy if exists "status_archives_own" on public.status_archives;
create policy "status_archives_own"
on public.status_archives for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Notifications
drop policy if exists "notifications_own" on public.notifications;
create policy "notifications_own"
on public.notifications for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());


-- ----------------------------------------------------------------------------
-- PRIVATE PHONEBOOK DISCOVERY HARDENING
-- Applied to the linked Supabase project in migration secure_private_phonebook_discovery.
-- Profiles are visible only to their owner, matched phone contacts, or existing chat peers.
-- Phone columns are not selectable through the public profiles Data API.
-- Directory RPC returns only contacts matched by sync_status_contacts.
-- ----------------------------------------------------------------------------

drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "Profiles visibles par utilisateurs connectés" on public.profiles;
drop policy if exists "profiles_select_self_or_contacts" on public.profiles;

create policy "profiles_select_self_or_contacts"
on public.profiles for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1 from public.status_contacts sc
    where sc.viewer_id = (select auth.uid())
      and sc.publisher_id = profiles.id
  )
  or exists (
    select 1
    from public.conversation_members mine
    join public.conversation_members peer on peer.conversation_id = mine.conversation_id
    where mine.user_id = (select auth.uid()) and peer.user_id = profiles.id
  )
);

revoke select on table public.profiles from authenticated;
grant select (
  id, username, full_name, avatar_url, bio, last_seen,
  is_online, show_online_status, show_read_receipts,
  disappearing_ttl_seconds, app_lock_enabled, created_at, updated_at
) on table public.profiles to authenticated;

create or replace function public.search_users(search_query text)
returns table (id uuid, full_name text, username text, avatar_url text, bio text, last_seen timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public
as $function$
declare uid uuid := auth.uid(); q text := lower(btrim(coalesce(search_query, '')));
begin
  if uid is null then raise exception 'Utilisateur non authentifié'; end if;
  return query
  select p.id, p.full_name, p.username, p.avatar_url, p.bio, p.last_seen, p.created_at
  from public.status_contacts sc
  join public.profiles p on p.id = sc.publisher_id
  where sc.viewer_id = uid and p.id <> uid
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = p.id and b.blocked_id = uid)
         or (b.blocker_id = uid and b.blocked_id = p.id)
    )
    and (q = '' or position(regexp_replace(q, '^@', '') in lower(coalesce(p.full_name, ''))) > 0
         or position(regexp_replace(q, '^@', '') in lower(coalesce(p.username, ''))) > 0)
  order by p.full_name asc limit 100;
end;
$function$;
revoke all on function public.search_users(text) from public, anon;
grant execute on function public.search_users(text) to authenticated;
revoke all on function public.sync_status_contacts(text[]) from public, anon;
grant execute on function public.sync_status_contacts(text[]) to authenticated;


-- Legacy phone matching RPCs are disabled; phonebook sync no longer returns matched IDs.
drop function if exists public.sync_status_contacts(text[]);
create function public.sync_status_contacts(phone_digits text[])
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Utilisateur non authentifié'; end if;
  if phone_digits is not null and cardinality(phone_digits) > 500 then
    raise exception 'Trop de numéros à la fois (500 maximum).';
  end if;
  delete from public.status_contacts where viewer_id = uid;
  if phone_digits is null or cardinality(phone_digits) = 0 then return; end if;
  with wanted as (
    select distinct regexp_replace(regexp_replace(d, '\D', '', 'g'), '^0+', '') as digits
    from unnest(phone_digits) as d
  ),
  matched as (
    select distinct pp.user_id as matched_id
    from public.profile_phones pp
    join wanted w
      on char_length(w.digits) >= 8
     and right(regexp_replace(coalesce(pp.phone_e164, ''), '\D', '', 'g'), char_length(w.digits)) = w.digits
    where pp.user_id <> uid
      and not exists (
        select 1 from public.blocked_users bu
        where (bu.blocker_id = pp.user_id and bu.blocked_id = uid)
           or (bu.blocker_id = uid and bu.blocked_id = pp.user_id)
      )
  )
  insert into public.status_contacts (viewer_id, publisher_id)
  select uid, matched.matched_id from matched
  on conflict do nothing;
end;
$function$;
revoke all on function public.sync_status_contacts(text[]) from public, anon;
grant execute on function public.sync_status_contacts(text[]) to authenticated;
revoke all on function public.find_contacts_on_pulsechat(text[]) from public, anon, authenticated;
revoke all on function public.match_phone_contacts(text[]) from public, anon, authenticated;


-- Directory lookup runs as invoker and is constrained by both profiles and
-- status_contacts RLS; no elevated profile-reading privilege is needed.
create or replace function public.search_users(search_query text)
returns table (
  id uuid, full_name text, username text, avatar_url text,
  bio text, last_seen timestamptz, created_at timestamptz
)
language sql stable security invoker set search_path = public
as $function$
  select p.id, p.full_name, p.username, p.avatar_url, p.bio, p.last_seen, p.created_at
  from public.status_contacts sc
  join public.profiles p on p.id = sc.publisher_id
  where sc.viewer_id = (select auth.uid())
    and p.id <> (select auth.uid())
    and not exists (
      select 1 from public.blocked_users b
      where (b.blocker_id = p.id and b.blocked_id = (select auth.uid()))
         or (b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
    )
    and (
      lower(btrim(coalesce(search_query, ''))) = ''
      or position(regexp_replace(lower(btrim(search_query)), '^@', '') in lower(coalesce(p.full_name, ''))) > 0
      or position(regexp_replace(lower(btrim(search_query)), '^@', '') in lower(coalesce(p.username, ''))) > 0
    )
  order by p.full_name asc
  limit 100;
$function$;
revoke all on function public.search_users(text) from public, anon;
grant execute on function public.search_users(text) to authenticated;
