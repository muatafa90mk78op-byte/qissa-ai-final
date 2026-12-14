-- Rendered clips. Boundaries are in source-timeline seconds. `score` and
-- `score_breakdown` stay null until a real analysis supplies them: a clip cut by
-- hand is never given an invented score.
create table if not exists clips (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  title text not null,
  start_sec double precision not null,
  end_sec double precision not null,
  aspect text not null,
  crop_x double precision not null default 0.5,
  crop_y double precision not null default 0.5,
  origin text not null default 'manual',
  score integer,
  score_breakdown jsonb,
  explanation text,
  status text not null default 'RENDERING',
  error_code text,
  storage_key text,
  size_bytes bigint,
  duration_sec double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clips_project_idx on clips (project_id, created_at desc);
