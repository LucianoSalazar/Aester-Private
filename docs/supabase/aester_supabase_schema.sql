-- Aester Supabase proposed schema.
-- Do not run automatically. Review in Supabase SQL editor first.

create extension if not exists pgcrypto;

create table if not exists public.aester_users (
  id uuid primary key default gen_random_uuid(),
  display_name text,
  username text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.aester_tool_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references public.aester_users(id) on delete set null,
  source text,
  tool_name text,
  intent text,
  payload jsonb not null default '{}'::jsonb,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.aester_finance_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references public.aester_users(id) on delete set null,
  date date,
  datetime timestamptz,
  amount numeric not null,
  currency text not null default 'CLP',
  category text,
  description text,
  source text,
  created_at timestamptz not null default now()
);

create table if not exists public.aester_pending_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references public.aester_users(id) on delete set null,
  action_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.aester_google_docs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references public.aester_users(id) on delete set null,
  title text,
  doc_id text,
  url text,
  purpose text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.aester_gmail_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references public.aester_users(id) on delete set null,
  draft_id text,
  recipient text,
  subject text,
  status text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.aester_drive_refs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references public.aester_users(id) on delete set null,
  file_id text,
  name text,
  mime_type text,
  url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.aester_users enable row level security;
alter table public.aester_tool_events enable row level security;
alter table public.aester_finance_expenses enable row level security;
alter table public.aester_pending_actions enable row level security;
alter table public.aester_google_docs enable row level security;
alter table public.aester_gmail_drafts enable row level security;
alter table public.aester_drive_refs enable row level security;

-- RLS recommendation for future multiuser mode:
-- 1. Keep service role only in the local backend, never in frontend code.
-- 2. Add policies that restrict rows by user_id when app auth is introduced.
-- 3. Until user auth is mapped, do not expose these tables directly to browsers.
-- 4. Do not store Google OAuth tokens in these tables in this phase.
