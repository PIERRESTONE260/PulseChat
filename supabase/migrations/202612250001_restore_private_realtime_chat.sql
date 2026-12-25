-- PulseChat: restore private Realtime channels for presence, messaging, typing and sidebar updates.
-- Postgres Changes remain row-filtered by the existing RLS policies on public tables.

-- Global online presence: all authenticated users may see and publish their presence.
drop policy if exists "pulsechat_global_presence_read" on realtime.messages;
create policy "pulsechat_global_presence_read"
on realtime.messages for select to authenticated
using (extension = 'presence' and realtime.topic() = 'global-online-users');

drop policy if exists "pulsechat_global_presence_write" on realtime.messages;
create policy "pulsechat_global_presence_write"
on realtime.messages for insert to authenticated
with check (extension = 'presence' and realtime.topic() = 'global-online-users');

-- The conversation sidebar listens to Postgres Changes. The actual rows remain
-- restricted by the existing RLS policies on conversations and messages.
drop policy if exists "pulsechat_sidebar_private_channel_read" on realtime.messages;
create policy "pulsechat_sidebar_private_channel_read"
on realtime.messages for select to authenticated
using (realtime.topic() = 'sidebar-conversations-sync');

-- Per-user incoming-message notification channel.
drop policy if exists "pulsechat_incoming_notifications_private_read" on realtime.messages;
create policy "pulsechat_incoming_notifications_private_read"
on realtime.messages for select to authenticated
using (realtime.topic() = 'incoming-notifications-' || auth.uid()::text);

-- Per-conversation Broadcast (typing/reactions) is limited to conversation members.
drop policy if exists "pulsechat_chat_room_broadcast_read" on realtime.messages;
create policy "pulsechat_chat_room_broadcast_read"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and realtime.topic() like 'chat-room-%'
  and exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id::text = substring(realtime.topic() from 11)
      and cm.user_id = auth.uid()
  )
);

drop policy if exists "pulsechat_chat_room_broadcast_write" on realtime.messages;
create policy "pulsechat_chat_room_broadcast_write"
on realtime.messages for insert to authenticated
with check (
  extension = 'broadcast'
  and realtime.topic() like 'chat-room-%'
  and exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id::text = substring(realtime.topic() from 11)
      and cm.user_id = auth.uid()
  )
);

-- Typing is also delivered to the recipient's private inbox so the sidebar
-- can show "En train d'écrire…" even when that recipient has left the chat.
drop policy if exists "pulsechat_typing_inbox_read_own" on realtime.messages;
create policy "pulsechat_typing_inbox_read_own"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and realtime.topic() like 'typing-inbox-%'
  and substring(realtime.topic() from 14) ~* '^[0-9a-f-]{36}

drop policy if exists "pulsechat_typing_inbox_write_shared_conversation" on realtime.messages;
create policy "pulsechat_typing_inbox_write_shared_conversation"
on realtime.messages for insert to authenticated
with check (
  extension = 'broadcast'
  and realtime.topic() like 'typing-inbox-%'
  and substring(realtime.topic() from 14) ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1
    from public.conversation_members sender_member
    join public.conversation_members recipient_member
      on recipient_member.conversation_id = sender_member.conversation_id
    where sender_member.user_id = auth.uid()
      and recipient_member.user_id::text = substring(realtime.topic() from 14)
  )
);

  and (
    substring(realtime.topic() from 14) = auth.uid()::text
    or exists (
      select 1
      from public.conversation_members sender_member
      join public.conversation_members recipient_member
        on recipient_member.conversation_id = sender_member.conversation_id
      where sender_member.user_id = auth.uid()
        and recipient_member.user_id::text = substring(realtime.topic() from 14)
    )
  )
);

drop policy if exists "pulsechat_typing_inbox_write_shared_conversation" on realtime.messages;
create policy "pulsechat_typing_inbox_write_shared_conversation"
on realtime.messages for insert to authenticated
with check (
  extension = 'broadcast'
  and realtime.topic() like 'typing-inbox-%'
  and substring(realtime.topic() from 14) ~* '^[0-9a-f-]{36}$'
  and exists (
    select 1
    from public.conversation_members sender_member
    join public.conversation_members recipient_member
      on recipient_member.conversation_id = sender_member.conversation_id
    where sender_member.user_id = auth.uid()
      and recipient_member.user_id::text = substring(realtime.topic() from 14)
  )
);
