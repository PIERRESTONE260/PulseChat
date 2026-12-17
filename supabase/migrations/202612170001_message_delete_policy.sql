-- Allow authenticated users to delete only messages they sent.
-- This policy is required for the in-chat delete action to work consistently
-- for text, audio, images, videos, and other message types.

drop policy if exists "messages_delete_sender" on public.messages;

create policy "messages_delete_sender"
on public.messages
for delete
to authenticated
using (sender_id = (select auth.uid()));
