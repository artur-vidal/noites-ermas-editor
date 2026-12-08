-- Public bucket for game art the app shows (e.g. element icons).
-- The files themselves are NOT in the repository (they come from private/ and are uploaded
-- with `npm run assets:upload`); only this bucket definition is.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('game-assets', 'game-assets', true, 1048576, array['image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

-- Reading a public bucket needs no policy. Uploads/deletes are done with the CLI (service role),
-- so the app itself gets no write access.
