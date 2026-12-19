-- PulseChat: authorize the private incoming-call inbox.
-- Call-specific broadcast policies already restrict call:<uuid> topics to conversation members.
drop policy if exists "authenticated_users_can_receive_call_inbox" on realtime.messages;
create policy "authenticated_users_can_receive_call_inbox"
on realtime.messages
for select
to authenticated
using (
  extension = 'broadcast'
  and realtime.topic() = 'pulsechat-calls-inbox'
);
