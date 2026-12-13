-- CLIPORA AI initial schema: accounts, projects, verified media assets,
-- ingestion jobs and their persisted state transitions.
create extension if not exists "pgcrypto";

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  locale text not null default 'en',
  theme text not null default 'dark',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  source_type text not null,
  source_url text,
  source_name text,
  source_provider text,
  state text not null default 'CREATED',
  error_code text,
  error_message text,
  duration_sec double precision,
  thumbnail_key text,
  settings jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_user_created_idx on projects (user_id, created_at desc);

create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  storage_key text not null,
  sha256 text,
  mime_type text,
  size_bytes bigint,
  duration_sec double precision,
  streams jsonb,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  step text not null,
  status text not null,
  error_code text,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_project_idx on jobs (project_id);

create table if not exists job_events (
  id bigserial primary key,
  job_id uuid not null references jobs(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  state text not null,
  message text,
  created_at timestamptz not null default now()
);
create index if not exists job_events_project_idx on job_events (project_id, created_at);

create table if not exists audit_events (
  id bigserial primary key,
  user_id uuid,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
