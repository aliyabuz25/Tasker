-- Photo / scan of a paper list → tasks (Structured-style). The image is kept with the message so "↻ Yenidən" can read it again.
-- Images are downscaled in the browser (≤1600 px JPEG). Old ones can be removed: delete from message_images where created_at < now() - interval '30 days'.
alter table messages add column if not exists has_image boolean not null default false;
create table if not exists message_images (
  message_id uuid primary key references messages on delete cascade,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
