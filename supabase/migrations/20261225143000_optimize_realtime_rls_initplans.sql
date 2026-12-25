-- Optimize auth.uid() and realtime.topic() evaluation in PulseChat private Realtime policies.
-- Preserve each policy's role, command, permissive mode and access predicate.
DO $$
DECLARE
  p record;
  v_sql text;
  v_qual text;
  v_check text;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'realtime'
      AND tablename = 'messages'
      AND policyname IN (
        'pulsechat_chat_room_broadcast_read',
        'pulsechat_chat_room_broadcast_write',
        'pulsechat_incoming_notifications_private_read',
        'pulsechat_typing_inbox_read_own',
        'pulsechat_typing_inbox_write_shared_conversation'
      )
  LOOP
    v_qual := CASE WHEN p.qual IS NULL THEN NULL ELSE replace(replace(p.qual, 'auth.uid()', '(select auth.uid())'), 'realtime.topic()', '(select realtime.topic())') END;
    v_check := CASE WHEN p.with_check IS NULL THEN NULL ELSE replace(replace(p.with_check, 'auth.uid()', '(select auth.uid())'), 'realtime.topic()', '(select realtime.topic())') END;
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    v_sql := format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s', p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, array_to_string(p.roles, ', '));
    IF v_qual IS NOT NULL THEN v_sql := v_sql || format(' USING (%s)', v_qual); END IF;
    IF v_check IS NOT NULL THEN v_sql := v_sql || format(' WITH CHECK (%s)', v_check); END IF;
    EXECUTE v_sql;
  END LOOP;
END $$;
