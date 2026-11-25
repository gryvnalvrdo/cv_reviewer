alter table public.candidates
  add column if not exists talent_pool boolean not null default false,
  add column if not exists talent_tags text[] not null default '{}',
  add column if not exists whatsapp_invited_at timestamptz,
  add column if not exists interview_questions jsonb not null default '[]'::jsonb;

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  actor_role text not null default '',
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.interview_scorecards (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  communication smallint not null check (communication between 1 and 5),
  technical smallint not null check (technical between 1 and 5),
  attitude smallint not null check (attitude between 1 and 5),
  culture_fit smallint not null check (culture_fit between 1 and 5),
  recommendation text not null check (recommendation in ('hire', 'hold', 'no')) default 'hold',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (candidate_id, reviewer_id)
);

drop trigger if exists trg_scorecards_updated_at on public.interview_scorecards;
create trigger trg_scorecards_updated_at
  before update on public.interview_scorecards
  for each row execute function private.set_updated_at();

create index if not exists activity_logs_created_idx
  on public.activity_logs (created_at desc);

create index if not exists activity_logs_actor_idx
  on public.activity_logs (actor_id, created_at desc);

create index if not exists scorecards_candidate_idx
  on public.interview_scorecards (candidate_id, updated_at desc);

create index if not exists candidates_dedup_global_idx
  on public.candidates (dedup_hash);

create index if not exists candidates_talent_pool_idx
  on public.candidates (talent_pool)
  where talent_pool = true;

alter table public.activity_logs enable row level security;
alter table public.interview_scorecards enable row level security;

drop policy if exists "activity_logs_select_admin" on public.activity_logs;
create policy "activity_logs_select_admin"
  on public.activity_logs for select
  to authenticated
  using (private.current_user_role() = 'admin');

drop policy if exists "activity_logs_insert_authenticated" on public.activity_logs;
create policy "activity_logs_insert_authenticated"
  on public.activity_logs for insert
  to authenticated
  with check (
    actor_id = (select auth.uid())
    and private.current_user_role() in ('admin', 'recruiter', 'reviewer')
  );

drop policy if exists "scorecards_select_authorized" on public.interview_scorecards;
create policy "scorecards_select_authorized"
  on public.interview_scorecards for select
  to authenticated
  using (
    exists (
      select 1 from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  );

drop policy if exists "scorecards_insert_authorized" on public.interview_scorecards;
create policy "scorecards_insert_authorized"
  on public.interview_scorecards for insert
  to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  );

drop policy if exists "scorecards_update_own" on public.interview_scorecards;
create policy "scorecards_update_own"
  on public.interview_scorecards for update
  to authenticated
  using (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  )
  with check (
    reviewer_id = (select auth.uid())
    and exists (
      select 1 from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  );
