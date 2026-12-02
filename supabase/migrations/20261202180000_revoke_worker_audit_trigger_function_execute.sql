-- Trigger execution is checked when a trigger is created, not for each row operation.
-- Keep this append-only audit guard unavailable as a directly callable API routine.
revoke all on function public.prevent_worker_admin_audit_mutation()
  from public, anon, authenticated, service_role;
