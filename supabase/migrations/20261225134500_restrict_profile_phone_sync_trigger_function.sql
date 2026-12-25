-- PulseChat: the phone sync function is invoked by a database trigger, not by client RPC.
-- Remove direct API execution while preserving trigger execution.
revoke execute on function public.sync_profile_phone_from_auth_user() from public, anon, authenticated;
