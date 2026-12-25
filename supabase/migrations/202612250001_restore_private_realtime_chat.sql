-- PulseChat: authorize private Realtime channels for presence, notifications and typing.
-- Row-level access to public tables remains governed by their own RLS policies.

drop policy if exists "pulsechat_global_presence_read" on realtime.messages;
create policy "pulsechat_global_presence_read"
on realtime.messages for select to authenticated
using (extension = 'presence' and realtime.topic() = 'global-online-users');

drop policy if exists "pulsechat_global_presence_write" on realtime.messages;
create policy "pulsechat_global_presence_write"
on realtime.messages for insert to authenticated
with check (extension = 'presence' and realtime.topic() = 'global-online-users');

drop policy if exists "pulsechat_sidebar_private_channel_read" on realtime.messages;
create policy "pulsechat_sidebar_private_channel_read"
on realtime.messages for select to authenticated
using (realtime.topic() = 'sidebar-conversations-sync');

drop policy if exists "pulsechat_incoming_notifications_private_read" on realtime.messages;
create policy "pulsechat_incoming_notifications_private_read"
on realtime.messages for select to authenticated
using (realtime.topic() = 'incoming-notifications-' || auth.uid()::text);

drop policy if exists "pulsechat_chat_room_broadcast_read" on realtime.messages;
create policy "pulsechat_chat_room_broadcast_read"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and realtime.topic() like 'chat-room-%'
  and exists (
    select 1 from public.conversation_members cm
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
    select 1 from public.conversation_members cm
    where cm.conversation_id::text = substring(realtime.topic() from 11)
      and cm.user_id = auth.uid()
  )
);

drop policy if exists "pulsechat_typing_inbox_read_own" on realtime.messages;
create policy "pulsechat_typing_inbox_read_own"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and realtime.topic() like 'typing-inbox-%'
  and substring(realtime.topic() from 14) ~* '^[0-9a-f-]{36}$'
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
