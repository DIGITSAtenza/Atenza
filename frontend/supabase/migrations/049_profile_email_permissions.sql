begin;
-- Linked email changes require a separate verified identity workflow.
revoke update (email) on public.users from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
