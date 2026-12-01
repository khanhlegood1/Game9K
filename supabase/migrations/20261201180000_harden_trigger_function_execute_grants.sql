-- Restrict trigger-only and authorization helper functions from direct API execution.
-- PostgreSQL checks trigger-function EXECUTE privilege when the trigger is created,
-- not on every row operation, so these revokes do not disable existing triggers.

revoke all on function public.handle_new_user()
  from public, anon, authenticated, service_role;

revoke all on function public.revoke_ineligible_arena_battles()
  from public, anon, authenticated, service_role;

revoke all on function public.set_updated_at()
  from public, anon, authenticated, service_role;

alter function public.set_updated_at() set search_path = '';

revoke all on function public.has_current_user_role(public.app_role)
  from public, anon;
grant execute on function public.has_current_user_role(public.app_role)
  to authenticated, service_role;
