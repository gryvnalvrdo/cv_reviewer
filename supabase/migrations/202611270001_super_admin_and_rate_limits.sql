alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('super_admin', 'admin', 'recruiter', 'reviewer'));

create or replace function private.is_admin_or_above()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and is_active = true
      and role in ('super_admin', 'admin')
  );
$$;

create or replace function private.can_access_job(target_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.is_admin_or_above()
    or exists (
      select 1
      from public.job_members jm
      join public.profiles p on p.id = jm.user_id
      where jm.job_id = target_job_id
        and jm.user_id = (select auth.uid())
        and p.is_active = true
    );
$$;

drop policy if exists "profiles_update_admin_or_self" on public.profiles;
create policy "profiles_update_admin_or_self"
  on public.profiles
  for update
  to authenticated
  using (
    (select auth.uid()) = id
    or (
      private.current_user_is_active()
      and (
        private.current_user_role() = 'super_admin'
        or (
          private.current_user_role() = 'admin'
          and role <> 'super_admin'
        )
      )
    )
  )
  with check (
    (
      (select auth.uid()) = id
      and role = private.current_user_role()
      and is_active = private.current_user_is_active()
    )
    or (
      private.current_user_is_active()
      and (
        private.current_user_role() = 'super_admin'
        or (
          private.current_user_role() = 'admin'
          and role in ('admin', 'recruiter', 'reviewer')
        )
      )
    )
  );

drop policy if exists "jobs_insert_admin_only" on public.jobs;
drop policy if exists "jobs_insert_hr" on public.jobs;
create policy "jobs_insert_hr"
  on public.jobs
  for insert
  to authenticated
  with check (
    private.current_user_is_active()
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
  );

drop policy if exists "jobs_update_member" on public.jobs;
drop policy if exists "jobs_update_hr" on public.jobs;
create policy "jobs_update_hr"
  on public.jobs
  for update
  to authenticated
  using (
    private.current_user_is_active()
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
    and private.can_access_job(id)
  )
  with check (
    private.current_user_is_active()
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
    and private.can_access_job(id)
  );

drop policy if exists "jobs_delete_admin_only" on public.jobs;
create policy "jobs_delete_admin_only"
  on public.jobs
  for delete
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "job_members_insert_admin" on public.job_members;
create policy "job_members_insert_admin"
  on public.job_members
  for insert
  to authenticated
  with check (private.is_admin_or_above());

drop policy if exists "job_members_delete_admin" on public.job_members;
create policy "job_members_delete_admin"
  on public.job_members
  for delete
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "candidates_insert_admin_recruiter" on public.candidates;
create policy "candidates_insert_admin_recruiter"
  on public.candidates
  for insert
  to authenticated
  with check (
    private.can_access_job(job_id)
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
  );

drop policy if exists "candidates_update_admin_recruiter" on public.candidates;
create policy "candidates_update_admin_recruiter"
  on public.candidates
  for update
  to authenticated
  using (
    private.can_access_job(job_id)
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
  )
  with check (
    private.can_access_job(job_id)
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
  );

drop policy if exists "candidates_delete_admin_only" on public.candidates;
create policy "candidates_delete_admin_only"
  on public.candidates
  for delete
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "notes_insert_authenticated" on public.candidate_notes;
create policy "notes_insert_authenticated"
  on public.candidate_notes
  for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter', 'reviewer')
    and exists (
      select 1
      from public.candidates c
      where c.id = candidate_id
        and private.can_access_job(c.job_id)
    )
  );

drop policy if exists "presets_insert_admin_only" on public.screening_presets;
create policy "presets_insert_admin_only"
  on public.screening_presets
  for insert
  to authenticated
  with check (private.is_admin_or_above());

drop policy if exists "presets_update_admin_only" on public.screening_presets;
create policy "presets_update_admin_only"
  on public.screening_presets
  for update
  to authenticated
  using (private.is_admin_or_above())
  with check (private.is_admin_or_above());

drop policy if exists "presets_delete_admin_only" on public.screening_presets;
create policy "presets_delete_admin_only"
  on public.screening_presets
  for delete
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "api_tokens_select_admin" on public.api_tokens;
create policy "api_tokens_select_admin"
  on public.api_tokens
  for select
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "api_tokens_insert_admin" on public.api_tokens;
create policy "api_tokens_insert_admin"
  on public.api_tokens
  for insert
  to authenticated
  with check (private.is_admin_or_above() and created_by = (select auth.uid()));

drop policy if exists "api_tokens_update_admin" on public.api_tokens;
create policy "api_tokens_update_admin"
  on public.api_tokens
  for update
  to authenticated
  using (private.is_admin_or_above())
  with check (private.is_admin_or_above());

drop policy if exists "api_tokens_delete_admin" on public.api_tokens;
create policy "api_tokens_delete_admin"
  on public.api_tokens
  for delete
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "activity_logs_select_admin" on public.activity_logs;
create policy "activity_logs_select_admin"
  on public.activity_logs
  for select
  to authenticated
  using (private.is_admin_or_above());

drop policy if exists "activity_logs_insert_member" on public.activity_logs;
create policy "activity_logs_insert_member"
  on public.activity_logs
  for insert
  to authenticated
  with check (
    actor_id = (select auth.uid())
    and private.current_user_is_active()
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter', 'reviewer')
  );

drop policy if exists "resumes_storage_insert_auth" on storage.objects;
create policy "resumes_storage_insert_auth"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and private.current_user_role() in ('super_admin', 'admin', 'recruiter')
    and (storage.foldername(name))[1] = 'jobs'
    and private.can_access_job(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists "resumes_storage_delete_admin" on storage.objects;
create policy "resumes_storage_delete_admin"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'resumes'
    and private.is_admin_or_above()
  );

create table if not exists private.rate_limits (
  key text primary key,
  hits integer not null default 1,
  reset_at timestamptz not null
);

create index if not exists idx_private_rate_limits_reset_at
  on private.rate_limits (reset_at);

create or replace function public.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_sec integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_reset_at timestamptz;
  v_hits integer;
  v_window interval := make_interval(secs => greatest(1, p_window_seconds));
begin
  delete from private.rate_limits
  where key <> p_key
    and reset_at < v_now - interval '1 hour';

  insert into private.rate_limits as rl (key, hits, reset_at)
  values (p_key, 1, v_now + v_window)
  on conflict (key) do update
    set hits = case
      when rl.reset_at <= v_now then 1
      else rl.hits + 1
    end,
    reset_at = case
      when rl.reset_at <= v_now then v_now + v_window
      else rl.reset_at
    end
  returning rl.hits, rl.reset_at
  into v_hits, v_reset_at;

  allowed := v_hits <= p_limit;
  remaining := greatest(0, p_limit - v_hits);
  retry_after_sec := case
    when v_hits <= p_limit then 0
    else greatest(1, ceil(extract(epoch from (v_reset_at - v_now)))::integer)
  end;
  return next;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

create or replace function public.revoke_user_sessions(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer := 0;
begin
  delete from auth.sessions
  where user_id = p_user_id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.revoke_user_sessions(uuid) to service_role;
