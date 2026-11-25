-- ============================================================================
-- CV Reviewer — Initial PostgreSQL & Supabase RLS Migration
-- ============================================================================

-- 1. Private schema for authorization helpers (not exposed to PostgREST Data API)
create schema if not exists private;

-- 2. Tables in public schema
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null check (role in ('admin', 'recruiter', 'reviewer')) default 'recruiter',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  department text not null default '',
  location text not null default '',
  description text not null default '',
  status text not null check (status in ('active', 'draft', 'closed')) default 'active',
  criteria jsonb not null default '{}'::jsonb,
  screening_questions jsonb not null default '[]'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_members (
  job_id uuid not null references public.jobs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  can_edit_criteria boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (job_id, user_id)
);

create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  external_key text,
  dedup_hash text not null,
  source_platform text not null check (
    source_platform in (
      'glints',
      'jobstreet',
      'linkedin',
      'facebook',
      'email',
      'whatsapp',
      'apply_link',
      'manual_upload'
    )
  ),
  secondary_sources text[] not null default '{}',
  stage text not null check (
    stage in ('new', 'shortlisted', 'interview', 'offer', 'rejected')
  ) default 'new',
  shortlisted boolean not null default false,
  nama text not null,
  email text not null default '',
  phone text not null default '',
  usia integer not null default 0,
  gender text not null default '',
  lokasi text not null default '',
  jarak_km numeric(6,2),
  gaji_raw text not null default '',
  gaji_rp bigint not null default 0,
  pengalaman_raw text not null default '',
  pengalaman_tahun numeric(5,2) not null default 0,
  tentang_saya text not null default '',
  pengalaman_kerja text not null default '',
  tabel_pengalaman text not null default '',
  pendidikan text not null default '',
  tabel_pendidikan text not null default '',
  skill_kriteria text not null default '',
  skills_list text[] not null default '{}',
  preferensi_kerja text not null default '',
  sertifikat text not null default '',
  organisasi text not null default '',
  informasi_tambahan text not null default '',
  profil_lengkap_raw text not null default '',
  ai_summary text not null default '',
  cv_file_path text,
  tanggal_melamar text not null default '',
  terakhir_aktif text not null default '',
  applied_at timestamptz not null default now(),
  raw_payload jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.candidate_notes (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.screening_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  criteria jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  label text not null,
  token_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Indexes
create unique index if not exists candidates_job_ext_key_uidx
  on public.candidates (job_id, external_key)
  where external_key is not null;

create index if not exists candidates_job_stage_idx
  on public.candidates (job_id, stage);

create index if not exists candidates_job_source_idx
  on public.candidates (job_id, source_platform);

create index if not exists candidates_job_dedup_idx
  on public.candidates (job_id, dedup_hash);

create unique index if not exists candidates_job_dedup_hash_uidx
  on public.candidates (job_id, dedup_hash)
  where dedup_hash <> '';

create index if not exists candidates_job_shortlisted_idx
  on public.candidates (job_id, shortlisted)
  where shortlisted = true;

create index if not exists candidate_notes_cand_idx
  on public.candidate_notes (candidate_id, created_at desc);

create index if not exists job_members_user_idx
  on public.job_members (user_id);

create index if not exists jobs_created_by_idx
  on public.jobs (created_by);

create index if not exists api_tokens_user_idx
  on public.api_tokens (user_id);

-- 4. Private Helper Functions & Triggers
create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.profiles
  where id = (select auth.uid())
    and is_active = true
  limit 1;
$$;

create or replace function private.can_access_job(target_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_active = true
      and (
        p.role in ('admin', 'recruiter')
        or exists (
          select 1
          from public.job_members jm
          where jm.job_id = target_job_id
            and jm.user_id = p.id
        )
      )
  );
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_jobs_updated_at on public.jobs;
create trigger trg_jobs_updated_at
  before update on public.jobs
  for each row execute function private.set_updated_at();

drop trigger if exists trg_candidates_updated_at on public.candidates;
create trigger trg_candidates_updated_at
  before update on public.candidates
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_count integer;
  assigned_role text;
  derived_name text;
begin
  -- First registered user automatically becomes HR Admin; subsequent users default to recruiter
  -- Never trust user-editable raw_user_meta_data for authorization role!
  select count(*) into existing_count from public.profiles;
  if existing_count = 0 then
    assigned_role := 'admin';
  else
    assigned_role := 'recruiter';
  end if;

  derived_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(new.email, 'hr@perusahaan.local'), '@', 1)
  );

  insert into public.profiles (id, email, full_name, role, is_active)
  values (new.id, coalesce(new.email, ''), derived_name, assigned_role, true)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 5. Enable Row-Level Security on ALL public tables
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.job_members enable row level security;
alter table public.candidates enable row level security;
alter table public.candidate_notes enable row level security;
alter table public.screening_presets enable row level security;
alter table public.api_tokens enable row level security;

-- 6. RLS Policies (always explicit TO authenticated, never auth.role())

-- profiles
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (
    (select auth.uid()) = id
    or private.current_user_role() in ('admin', 'recruiter')
  );

create or replace function private.current_user_is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select is_active from public.profiles where id = (select auth.uid()) limit 1),
    true
  );
$$;

drop policy if exists "profiles_update_admin_or_self" on public.profiles;
create policy "profiles_update_admin_or_self"
  on public.profiles for update
  to authenticated
  using (
    (select auth.uid()) = id
    or private.current_user_role() = 'admin'
  )
  with check (
    private.current_user_role() = 'admin'
    or (
      (select auth.uid()) = id
      and role = private.current_user_role()
      and is_active = private.current_user_is_active()
    )
  );

-- jobs
drop policy if exists "jobs_select_authorized" on public.jobs;
create policy "jobs_select_authorized"
  on public.jobs for select
  to authenticated
  using (private.can_access_job(id));

drop policy if exists "jobs_insert_hr" on public.jobs;
create policy "jobs_insert_hr"
  on public.jobs for insert
  to authenticated
  with check (private.current_user_role() in ('admin', 'recruiter'));

drop policy if exists "jobs_update_hr" on public.jobs;
create policy "jobs_update_hr"
  on public.jobs for update
  to authenticated
  using (private.current_user_role() in ('admin', 'recruiter'))
  with check (private.current_user_role() in ('admin', 'recruiter'));

drop policy if exists "jobs_delete_admin" on public.jobs;
create policy "jobs_delete_admin"
  on public.jobs for delete
  to authenticated
  using (private.current_user_role() = 'admin');

-- job_members
drop policy if exists "job_members_select" on public.job_members;
create policy "job_members_select"
  on public.job_members for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.current_user_role() in ('admin', 'recruiter')
  );

drop policy if exists "job_members_manage_admin" on public.job_members;
create policy "job_members_manage_admin"
  on public.job_members for all
  to authenticated
  using (private.current_user_role() = 'admin')
  with check (private.current_user_role() = 'admin');

-- candidates
drop policy if exists "candidates_select_authorized" on public.candidates;
create policy "candidates_select_authorized"
  on public.candidates for select
  to authenticated
  using (private.can_access_job(job_id));

drop policy if exists "candidates_insert_hr" on public.candidates;
create policy "candidates_insert_hr"
  on public.candidates for insert
  to authenticated
  with check (
    private.current_user_role() in ('admin', 'recruiter')
    and private.can_access_job(job_id)
  );

drop policy if exists "candidates_update_authorized" on public.candidates;
create policy "candidates_update_authorized"
  on public.candidates for update
  to authenticated
  using (private.can_access_job(job_id))
  with check (private.can_access_job(job_id));

drop policy if exists "candidates_delete_hr" on public.candidates;
create policy "candidates_delete_hr"
  on public.candidates for delete
  to authenticated
  using (private.current_user_role() in ('admin', 'recruiter'));

-- candidate_notes
drop policy if exists "candidate_notes_select_authorized" on public.candidate_notes;
create policy "candidate_notes_select_authorized"
  on public.candidate_notes for select
  to authenticated
  using (
    exists (
      select 1 from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  );

drop policy if exists "candidate_notes_insert_authorized" on public.candidate_notes;
create policy "candidate_notes_insert_authorized"
  on public.candidate_notes for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  );

-- screening_presets
drop policy if exists "presets_select_authenticated" on public.screening_presets;
create policy "presets_select_authenticated"
  on public.screening_presets for select
  to authenticated
  using (private.current_user_role() in ('admin', 'recruiter', 'reviewer'));

drop policy if exists "presets_insert_hr" on public.screening_presets;
create policy "presets_insert_hr"
  on public.screening_presets for insert
  to authenticated
  with check (private.current_user_role() in ('admin', 'recruiter'));

drop policy if exists "presets_update_hr" on public.screening_presets;
create policy "presets_update_hr"
  on public.screening_presets for update
  to authenticated
  using (private.current_user_role() in ('admin', 'recruiter'))
  with check (private.current_user_role() in ('admin', 'recruiter'));

drop policy if exists "presets_delete_hr" on public.screening_presets;
create policy "presets_delete_hr"
  on public.screening_presets for delete
  to authenticated
  using (private.current_user_role() in ('admin', 'recruiter'));

-- api_tokens
drop policy if exists "api_tokens_select_own" on public.api_tokens;
create policy "api_tokens_select_own"
  on public.api_tokens for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.current_user_role() = 'admin'
  );

drop policy if exists "api_tokens_insert_own" on public.api_tokens;
create policy "api_tokens_insert_own"
  on public.api_tokens for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and private.current_user_role() in ('admin', 'recruiter')
  );

drop policy if exists "api_tokens_update_own" on public.api_tokens;
create policy "api_tokens_update_own"
  on public.api_tokens for update
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.current_user_role() = 'admin'
  )
  with check (
    user_id = (select auth.uid())
    or private.current_user_role() = 'admin'
  );

-- 7. Private Storage Bucket "resumes" + Policies
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes',
  'resumes',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array[
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];

drop policy if exists "resumes_select_hr" on storage.objects;
create policy "resumes_select_hr"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'resumes'
    and private.current_user_role() in ('admin', 'recruiter', 'reviewer')
  );

drop policy if exists "resumes_insert_hr" on storage.objects;
create policy "resumes_insert_hr"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and private.current_user_role() in ('admin', 'recruiter')
  );

drop policy if exists "resumes_update_hr" on storage.objects;
create policy "resumes_update_hr"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'resumes'
    and private.current_user_role() in ('admin', 'recruiter')
  )
  with check (
    bucket_id = 'resumes'
    and private.current_user_role() in ('admin', 'recruiter')
  );

drop policy if exists "resumes_delete_hr" on storage.objects;
create policy "resumes_delete_hr"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'resumes'
    and private.current_user_role() in ('admin', 'recruiter')
  );

-- 8. Seed Default Presets & Starter "Finance" Job Box
insert into public.screening_presets (name, criteria)
values
(
  'Preset Kosong (Reset Semua)',
  '{
    "top_n": 20,
    "max_salary_rp": 0,
    "min_exp_years": 0,
    "min_age": 0,
    "max_age": 0,
    "gender": "Semua",
    "max_distance_km": 0,
    "location_keywords": [],
    "location_mode": "both",
    "min_education_level": "Semua",
    "edu_keywords": [],
    "skill_keywords": [],
    "skill_mode": "all",
    "work_keywords": [],
    "work_mode": "any",
    "cert_keywords": [],
    "work_status": "Semua",
    "exp_type": "Semua",
    "active_status": "Semua",
    "quality_filter": "Semua",
    "weights": {
      "edu": 35, "location": 25, "skill": 20, "work": 15,
      "exp_years": 15, "exp_type": 15, "work_status": 15,
      "salary": 10, "age": 10, "gender": 10, "cert": 10, "active": 10
    },
    "custom_rules": []
  }'::jsonb
),
(
  'Lowongan Akuntan / Finance Makassar',
  '{
    "top_n": 20,
    "max_salary_rp": 4500000,
    "min_exp_years": 0.5,
    "min_age": 20,
    "max_age": 35,
    "gender": "Semua",
    "max_distance_km": 0,
    "location_keywords": ["Makassar"],
    "location_mode": "both",
    "min_education_level": "S1",
    "edu_keywords": ["Akuntansi", "Accountancy", "Keuangan", "Finance"],
    "skill_keywords": ["Accurate", "Zahir", "Excel", "Google Sheets", "Rekonsiliasi", "Buku besar"],
    "skill_mode": "any",
    "work_keywords": ["Akuntan", "Accounting", "Finance", "Kasir", "Pajak"],
    "work_mode": "any",
    "cert_keywords": ["Accurate", "Brevet"],
    "work_status": "Semua",
    "exp_type": "Semua",
    "active_status": "Semua",
    "quality_filter": "Semua",
    "weights": {
      "edu": 35, "location": 25, "skill": 20, "work": 15,
      "exp_years": 15, "exp_type": 15, "work_status": 15,
      "salary": 10, "age": 10, "gender": 10, "cert": 10, "active": 10
    },
    "custom_rules": [
      {
        "label": "Menguasai Software Akuntansi (Jawaban HRD)",
        "field": "informasi_tambahan",
        "mode": "any",
        "keywords": ["Accurate", "Zahir", "SAP", "MYOB"],
        "weight": 15
      }
    ]
  }'::jsonb
)
on conflict (name) do nothing;

insert into public.jobs (slug, title, department, location, description, status, criteria, screening_questions)
values (
  'finance',
  'Finance & Accounting',
  'Finance',
  'Makassar',
  'Mengelola pembukuan harian, rekonsiliasi bank, laporan keuangan bulanan, serta administrasi perpajakan.',
  'active',
  '{
    "top_n": 20,
    "max_salary_rp": 4500000,
    "min_exp_years": 0.5,
    "min_age": 20,
    "max_age": 35,
    "gender": "Semua",
    "max_distance_km": 0,
    "location_keywords": ["Makassar"],
    "location_mode": "both",
    "min_education_level": "S1",
    "edu_keywords": ["Akuntansi", "Accountancy", "Keuangan", "Finance"],
    "skill_keywords": ["Accurate / Zahir", "Excel / Google Sheets", "Rekonsiliasi"],
    "skill_mode": "any",
    "work_keywords": ["Akuntan", "Accounting", "Finance", "Kasir", "Pajak"],
    "work_mode": "any",
    "cert_keywords": ["Brevet", "Accurate"],
    "work_status": "Semua",
    "exp_type": "Semua",
    "active_status": "Semua",
    "quality_filter": "Semua",
    "weights": {
      "edu": 35, "location": 25, "skill": 20, "work": 15,
      "exp_years": 15, "exp_type": 15, "work_status": 15,
      "salary": 10, "age": 10, "gender": 10, "cert": 10, "active": 10
    },
    "custom_rules": []
  }'::jsonb,
  '[
    {"id": "q1", "label": "Software akuntansi apa saja yang pernah Anda gunakan? (Contoh: Accurate, Zahir, MYOB, SAP)", "required": true},
    {"id": "q2", "label": "Berapa tahun pengalaman langsung Anda di bidang Finance / Accounting / Pajak?", "required": true},
    {"id": "q3", "label": "Kapan Anda paling cepat dapat mulai bekerja jika diterima?", "required": false}
  ]'::jsonb
)
on conflict (slug) do nothing;
