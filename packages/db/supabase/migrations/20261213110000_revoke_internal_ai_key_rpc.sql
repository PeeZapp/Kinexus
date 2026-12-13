-- Lock down household AI key internals: these SECURITY DEFINER helpers must be
-- callable only via service_role (API), never via PostgREST as anon/authenticated.
--
-- Earlier migrations revoked from PUBLIC only. This project's default privileges
-- also grant EXECUTE on new public functions to anon + authenticated, so those
-- role grants remained. Revoke them explicitly, then stop the default leak.

revoke execute on function public.internal_get_household_ai_key_material(uuid)
  from public, anon, authenticated;
grant execute on function public.internal_get_household_ai_key_material(uuid)
  to service_role;

revoke execute on function public.internal_store_household_ai_key(
  uuid, public.ai_provider, text, text, public.ai_key_status, uuid
) from public, anon, authenticated;
grant execute on function public.internal_store_household_ai_key(
  uuid, public.ai_provider, text, text, public.ai_key_status, uuid
) to service_role;

revoke execute on function public.internal_remove_household_ai_key(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.internal_remove_household_ai_key(uuid, uuid)
  to service_role;

revoke execute on function public.internal_delete_household_ai_key(uuid)
  from public, anon, authenticated;
grant execute on function public.internal_delete_household_ai_key(uuid)
  to service_role;

revoke execute on function public.internal_set_household_ai_key_status(uuid, public.ai_key_status)
  from public, anon, authenticated;
grant execute on function public.internal_set_household_ai_key_status(uuid, public.ai_key_status)
  to service_role;

revoke execute on function public.internal_insert_ai_usage_log(
  uuid, uuid, text, public.ai_provider, public.ai_key_source, text, integer, integer, boolean, public.ai_usage_status
) from public, anon, authenticated;
grant execute on function public.internal_insert_ai_usage_log(
  uuid, uuid, text, public.ai_provider, public.ai_key_source, text, integer, integer, boolean, public.ai_usage_status
) to service_role;

-- Note: do not alter default privileges here. Hosted Supabase rejects
-- ALTER DEFAULT PRIVILEGES for roles the migrator does not own
-- (e.g. supabase_admin). New internal_* functions must revoke anon /
-- authenticated explicitly in their own migration, as this one does.
