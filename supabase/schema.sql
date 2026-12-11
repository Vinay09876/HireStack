-- HireStack database schema
-- Run this in the Supabase SQL Editor (Project -> SQL Editor -> New query)

-- ============================================================
-- companies
-- ============================================================
create table if not exists public.companies (
  id text primary key,
  name text not null,
  logo_url text,
  about text,
  website_url text,
  headquarters text,
  founded text,
  employees text,
  banner_gradient text,
  created_at timestamptz not null default now()
);

-- ============================================================
-- jobs
-- ============================================================
create table if not exists public.jobs (
  id text primary key,
  title text not null,
  company_id text not null references public.companies(id) on delete cascade,
  location text not null,
  job_type text not null check (job_type in ('Full-time', 'Internship', 'Contract')),
  experience_level text not null check (experience_level in ('Entry', 'Mid', 'Senior', 'Lead')),
  description text not null,
  responsibilities text[] not null default '{}',
  requirements text[] not null default '{}',
  qualifications text[] default '{}',
  salary_range text,
  application_url text not null,
  source_url text,
  posted_date date, -- null when the source doesn't provide a posting date
  is_active boolean not null default true,
  department text,
  is_remote boolean not null default false,
  created_at timestamptz not null default now(),
  -- set by the scraper to the run's start time whenever the job is seen;
  -- active jobs not seen in a successful run for their company are deactivated
  last_seen_at timestamptz not null default now()
);

create index if not exists jobs_company_id_idx on public.jobs(company_id);
create index if not exists jobs_posted_date_idx on public.jobs(posted_date desc);
create index if not exists jobs_is_active_idx on public.jobs(is_active);

-- ============================================================
-- profiles (one row per authenticated user, linked to auth.users)
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null default '',
  title text not null default '',
  preferred_roles text[] not null default '{}',
  preferred_locations text[] not null default '{}',
  bio text not null default '',
  notifications_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Auto-create a profile row whenever a new user signs up
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- saved_jobs (bookmarks, one row per user per job)
-- ============================================================
create table if not exists public.saved_jobs (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

-- ============================================================
-- Row Level Security
-- ============================================================
alter table public.companies enable row level security;
alter table public.jobs enable row level security;
alter table public.profiles enable row level security;
alter table public.saved_jobs enable row level security;

-- companies & jobs: publicly readable (this is a public job board)
create policy "Companies are viewable by everyone"
  on public.companies for select
  using (true);

create policy "Jobs are viewable by everyone"
  on public.jobs for select
  using (true);

-- profiles: users can only read/update their own profile
create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Lets the app recreate a user's own profile if it ever goes missing
-- (see migrations/004_profiles_self_heal.sql).
create policy "Users can create their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- saved_jobs: users can only manage their own bookmarks
create policy "Users can view their own saved jobs"
  on public.saved_jobs for select
  using (auth.uid() = user_id);

create policy "Users can save jobs for themselves"
  on public.saved_jobs for insert
  with check (auth.uid() = user_id);

create policy "Users can remove their own saved jobs"
  on public.saved_jobs for delete
  using (auth.uid() = user_id);

-- ============================================================
-- job_alerts (one saved alert profile per user)
-- ============================================================
create table if not exists public.job_alerts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null,
  skills text[] not null default '{}',
  experience_level text not null check (experience_level in ('Entry', 'Mid', 'Senior', 'Lead')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================
-- job_alert_sent (tracks which jobs were already emailed to a user,
-- so the daily digest never repeats a job across runs)
-- ============================================================
create table if not exists public.job_alert_sent (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

alter table public.job_alerts enable row level security;
alter table public.job_alert_sent enable row level security;

-- job_alerts: users can only manage their own alert preference
create policy "Users can view their own job alert"
  on public.job_alerts for select
  using (auth.uid() = user_id);

create policy "Users can create their own job alert"
  on public.job_alerts for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own job alert"
  on public.job_alerts for update
  using (auth.uid() = user_id);

create policy "Users can delete their own job alert"
  on public.job_alerts for delete
  using (auth.uid() = user_id);

-- job_alert_sent has no public policies: it's only ever written by the
-- server-side digest script using the service_role key, which bypasses RLS.

-- ============================================================
-- Read-only views used by the frontend (see migrations/002 for details).
-- security_invoker = true makes them run with the caller's privileges, so the
-- jobs/companies RLS policies above apply unchanged. Requires Postgres 15+.
-- ============================================================
create or replace view public.job_listings
with (security_invoker = true) as
select
  j.id,
  j.title,
  j.company_id,
  coalesce(c.name, j.company_id) as company_name,
  coalesce(c.logo_url, '') as company_logo,
  j.location,
  j.job_type,
  j.experience_level,
  j.description,
  j.responsibilities,
  j.requirements,
  j.qualifications,
  j.salary_range,
  j.application_url,
  j.posted_date,
  j.department,
  j.is_remote,
  j.created_at,
  lower(concat_ws(
    E'\n',
    j.title,
    coalesce(c.name, j.company_id),
    j.description,
    array_to_string(j.requirements, E'\n'),
    j.department
  )) as search_text
from public.jobs j
left join public.companies c on c.id = j.company_id
where j.is_active;

create or replace view public.company_job_counts
with (security_invoker = true) as
select company_id, count(*)::int as open_roles
from public.jobs
where is_active
group by company_id;

create or replace view public.job_locations
with (security_invoker = true) as
select distinct btrim(split_part(location, '(', 1)) as location
from public.jobs
where is_active;

revoke all on public.job_listings, public.company_job_counts, public.job_locations
  from public, anon, authenticated;
grant select on public.job_listings, public.company_job_counts, public.job_locations
  to anon, authenticated;
