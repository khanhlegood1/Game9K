-- Aggregate lifetime XP in PostgreSQL instead of downloading an unbounded ledger.
create or replace function public.get_player_loyalty_xp(p_player_id uuid)
returns bigint
language sql
stable
security definer
set search_path=''
as $$
  select coalesce(sum(xp), 0)::bigint
  from public.xp_ledger
  where player_id = p_player_id;
$$;

revoke all on function public.get_player_loyalty_xp(uuid) from public, anon, authenticated;
grant execute on function public.get_player_loyalty_xp(uuid) to service_role;

comment on function public.get_player_loyalty_xp(uuid) is
  'Returns the lifetime XP ledger aggregate for a player; callable only by trusted server service_role.';
