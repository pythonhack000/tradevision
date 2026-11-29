-- Security advisor fix: created by the dashboard's "enable RLS on new tables" option,
-- it must not be callable through the API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
