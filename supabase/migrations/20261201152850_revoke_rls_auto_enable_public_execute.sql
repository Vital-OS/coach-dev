-- Event-trigger helper must not be callable via PostgREST.
revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
