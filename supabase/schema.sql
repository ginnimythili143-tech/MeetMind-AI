-- MeetMind AI — Supabase Database Schema (Prototype without Authentication)
-- Run this SQL in your Supabase Dashboard -> SQL Editor.

create table if not exists public.meetings (
  id text primary key,
  title text not null,
  date date not null default current_date,
  transcript text not null default '',
  summary jsonb,
  source text not null default 'demo',
  provider text,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id text primary key,
  meeting_id text references public.meetings(id) on delete cascade,
  title text not null,
  description text not null default '',
  assignee text,
  priority text not null default 'Medium' check (priority in ('High', 'Medium', 'Low')),
  deadline text,
  status text not null default 'Pending' check (status in ('Pending', 'In Progress', 'Completed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_tasks_meeting_id on public.tasks(meeting_id);
create index if not exists idx_tasks_status on public.tasks(status);

-- Prototype policies: allows direct read/write without login.
-- For production apps with real users, add Supabase Auth and scope policies to auth.uid().
alter table public.meetings enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "Allow prototype access on meetings" on public.meetings;
create policy "Allow prototype access on meetings"
  on public.meetings for all using (true) with check (true);

drop policy if exists "Allow prototype access on tasks" on public.tasks;
create policy "Allow prototype access on tasks"
  on public.tasks for all using (true) with check (true);
