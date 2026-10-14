create table if not exists public.luna_health_checks (
  id uuid primary key default gen_random_uuid(),
  checked_at timestamptz not null default now(),
  status text not null check (status in ('Healthy', 'Degraded', 'Unavailable')),
  outcome text not null check (outcome in ('query_succeeded', 'query_failed')),
  duration_ms integer not null check (duration_ms >= 0),
  attempts smallint not null check (attempts between 1 and 2),
  error_category text not null default 'none'
);

alter table public.luna_health_checks enable row level security;

create index if not exists luna_health_checks_checked_at_idx
  on public.luna_health_checks (checked_at desc);
