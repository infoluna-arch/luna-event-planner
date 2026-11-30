create table if not exists public.luna_mcp_clients (
  client_id text primary key,
  client_name text not null,
  redirect_uris jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.luna_mcp_auth_codes (
  code_hash text primary key,
  client_id text not null references public.luna_mcp_clients(client_id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table if not exists public.luna_mcp_tokens (
  token_hash text primary key,
  token_kind text not null check (token_kind in ('access', 'refresh')),
  client_id text not null references public.luna_mcp_clients(client_id) on delete cascade,
  scope text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.luna_mcp_audit (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  client_id text not null,
  tool text not null,
  action text not null check (action in ('read', 'write', 'publish', 'delete', 'auth')),
  status text not null check (status in ('success', 'failed', 'rejected')),
  target_id text,
  details jsonb not null default '{}'::jsonb
);

create table if not exists public.luna_blog_publish_runs (
  id uuid primary key default gen_random_uuid(),
  checked_at timestamptz not null default now(),
  status text not null check (status in ('success', 'failed')),
  published_count integer not null default 0,
  error_category text not null default 'none'
);

create index if not exists luna_mcp_tokens_expiry_idx on public.luna_mcp_tokens (expires_at);
create index if not exists luna_mcp_audit_created_idx on public.luna_mcp_audit (created_at desc);
create index if not exists luna_blog_publish_runs_checked_idx on public.luna_blog_publish_runs (checked_at desc);

alter table public.luna_mcp_clients enable row level security;
alter table public.luna_mcp_auth_codes enable row level security;
alter table public.luna_mcp_tokens enable row level security;
alter table public.luna_mcp_audit enable row level security;
alter table public.luna_blog_publish_runs enable row level security;
