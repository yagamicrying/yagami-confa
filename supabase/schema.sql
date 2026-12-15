-- CONFA initial relational schema.
-- Apply in a Supabase project after configuring a trusted Telegram initData verification service.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  telegram_id bigint unique not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  invite_code text unique not null default encode(gen_random_bytes(6), 'hex'),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, profile_id)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique(workspace_id, name)
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_name text not null,
  phone text,
  address text not null,
  price numeric(12,2) not null default 0,
  category_id uuid references public.categories(id) on delete set null,
  service_name text,
  scheduled_date date,
  deadline time,
  status text not null default 'new' check (status in ('new','progress','done','cancelled')),
  note text,
  assignee_id uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_days (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  day date not null,
  day_type text not null check (day_type in ('work','off')),
  unique(workspace_id, day)
);

create index if not exists jobs_workspace_date_idx on public.jobs(workspace_id, scheduled_date);
create index if not exists jobs_workspace_status_idx on public.jobs(workspace_id, status);

-- Do not expose customer records through permissive anon policies.
-- Enable RLS and add membership policies only after the trusted auth bridge
-- maps verified Telegram initData to Supabase Auth users.
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.categories enable row level security;
alter table public.jobs enable row level security;
alter table public.workspace_days enable row level security;


-- Shared expense ledger (workspace-scoped).
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount > 0),
  spent_on date not null default current_date,
  note text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists expenses_workspace_date_idx on public.expenses(workspace_id, spent_on desc);

-- Invitation tokens are redeemed only by a trusted server after Telegram initData verification.
create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  token_hash text unique not null,
  created_by uuid not null references public.profiles(id),
  expires_at timestamptz not null,
  max_uses integer not null default 10 check (max_uses > 0),
  uses integer not null default 0 check (uses >= 0),
  created_at timestamptz not null default now()
);
create index if not exists workspace_invitations_workspace_idx on public.workspace_invitations(workspace_id);

alter table public.expenses enable row level security;
alter table public.workspace_invitations enable row level security;
