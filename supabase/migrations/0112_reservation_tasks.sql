-- Macro follow-through tasks for gear and space requests: one row per
-- request and step. Server-only; written by src/lib/reservation-tasks.
create table if not exists public.reservation_tasks (
  id uuid primary key default gen_random_uuid(),
  gear_reservation_id uuid references public.gear_reservations(id) on delete cascade,
  spaces_reservation_id uuid references public.spaces_reservations(id) on delete cascade,
  check (num_nonnulls(gear_reservation_id, spaces_reservation_id) = 1),
  step text not null check (step in ('confirm', 'prep', 'invoice')),
  title text not null,
  start_date date not null,
  due_date date not null,
  macro_task_id text,
  -- Last state written to Macro. Null until the first successful write.
  synced_state text check (synced_state in ('open', 'completed', 'canceled')),
  completed_at timestamptz,
  completed_by text,
  claimed_at timestamptz,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gear_reservation_id, step),
  unique (spaces_reservation_id, step)
);
create index if not exists reservation_tasks_open on public.reservation_tasks (updated_at)
  where synced_state is null or synced_state = 'open';

alter table public.reservation_tasks enable row level security;
revoke all on public.reservation_tasks from anon, authenticated;
grant all on public.reservation_tasks to service_role;
