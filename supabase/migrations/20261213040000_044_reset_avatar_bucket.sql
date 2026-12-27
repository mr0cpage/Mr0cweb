-- 044: public Storage bucket for role email avatars. Additive only.
-- Uploads are made only by the server with the service role after type and size checks.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reset-avatars', 'reset-avatars', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Rollback (manual):
--   delete from storage.objects where bucket_id = 'reset-avatars';
--   delete from storage.buckets where id = 'reset-avatars';
