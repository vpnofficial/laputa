-- Attachments are private, immutable objects. The JSON snapshot holds their paths.
begin;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('planner24-media', 'planner24-media', false, 26214400, array[
  'image/jpeg','image/png','image/webp','image/gif','image/avif','audio/*'
])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Even a permissive catch-all policy on another app must not expose this bucket.
-- A restrictive ALL policy applies its USING expression to new rows too.
drop policy if exists planner24_media_scope on storage.objects;
create policy planner24_media_scope on storage.objects as restrictive for all to public
  using (bucket_id <> 'planner24-media' or (
    split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/(photo|audio)-[0-9a-f]{64}-[0-9a-f]{32}$'
  ));
drop policy if exists planner24_media_immutable on storage.objects;
create policy planner24_media_immutable on storage.objects as restrictive for update to public
  using (bucket_id <> 'planner24-media') with check (bucket_id <> 'planner24-media');
drop policy if exists planner24_media_view on storage.objects;
create policy planner24_media_view on storage.objects for select to authenticated
  using (bucket_id = 'planner24-media');
drop policy if exists planner24_media_add on storage.objects;
create policy planner24_media_add on storage.objects for insert to authenticated
  with check (bucket_id = 'planner24-media');
drop policy if exists planner24_media_delete on storage.objects;
create policy planner24_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'planner24-media');
commit;
