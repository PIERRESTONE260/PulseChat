-- PulseChat: authorize the private Realtime inbox used for incoming call postgres_changes.
-- Call-specific Broadcast topics are separately protected by call membership policies.
drop policy if exists "pulsechat_calls_inbox_private_read" on realtime.messages;
create policy "pulsechat_calls_inbox_private_read"
on realtime.messages for select to authenticated
using (realtime.topic() = 'pulsechat-calls-inbox');
