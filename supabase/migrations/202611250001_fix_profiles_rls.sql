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
