-- The helper only reads the caller's own role assignment.
-- SECURITY INVOKER lets user_roles_select_own enforce row visibility instead of bypassing RLS.
create or replace function public.has_current_user_role(required_role public.app_role)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role = required_role
  );
$$;

revoke all on function public.has_current_user_role(public.app_role) from public, anon;
grant execute on function public.has_current_user_role(public.app_role) to authenticated;
