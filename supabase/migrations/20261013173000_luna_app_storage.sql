create table if not exists public.luna_documents (
  key text primary key check (key in ('content', 'blogs', 'enquiries')),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.luna_documents enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'luna-public',
  'luna-public',
  true,
  26214400,
  array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
