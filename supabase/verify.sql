-- Verification queries for Supabase schema, RLS, RPCs, and role execute privileges.

-- 1. Verify tables exist and RLS is enabled
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('reports', 'leads', 'usage', 'budget_usage')
order by c.relname;

-- 2. Verify functions exist and check execute privileges per role
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as args,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('bump', 'reserve_budget', 'reconcile_budget')
order by p.proname;
