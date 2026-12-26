-- Dedicated private bucket for Pulse STATUS media.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pulse-status-media',
  'pulse-status-media',
  false,
  52428800,
  array[
    'image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/webm','video/quicktime',
    'audio/webm','audio/mp4','audio/mpeg','audio/ogg'
  ]::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Pulse status media upload own folder" on storage.objects;
create policy "Pulse status media upload own folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'pulse-status-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Pulse status media read authorized statuses" on storage.objects;
create policy "Pulse status media read authorized statuses"
on storage.objects for select to authenticated
using (
  bucket_id = 'pulse-status-media'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (
      select 1
      from public.user_statuses us
      where us.media_url = storage.objects.name
        and us.expires_at > now()
        and (
          us.user_id = (select auth.uid())
          or public.can_view_statuses_of(us.user_id)
        )
    )
  )
);

drop policy if exists "Pulse status media delete own folder" on storage.objects;
create policy "Pulse status media delete own folder"
on storage.objects for delete to authenticated
using (
  bucket_id = 'pulse-status-media'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
