-- Optimize auth.uid() evaluation in public RLS policies.
-- Keep each policy's name, command, role, permissive mode and logical predicate unchanged.
DO $$
DECLARE
  p record;
  v_sql text;
  v_roles text;
  v_qual text;
  v_check text;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') LIKE '%auth.uid()%' OR coalesce(with_check, '') LIKE '%auth.uid()%')
  LOOP
    v_roles := array_to_string(p.roles, ', ');
    v_qual := CASE WHEN p.qual IS NULL THEN NULL
                   ELSE replace(p.qual, 'auth.uid()', '(select auth.uid())') END;
    v_check := CASE WHEN p.with_check IS NULL THEN NULL
                    ELSE replace(p.with_check, 'auth.uid()', '(select auth.uid())') END;
    EXECUTE format('DROP POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    v_sql := format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
                    p.policyname, p.schemaname, p.tablename, p.permissive, p.cmd, v_roles);
    IF v_qual IS NOT NULL THEN v_sql := v_sql || format(' USING (%s)', v_qual); END IF;
    IF v_check IS NOT NULL THEN v_sql := v_sql || format(' WITH CHECK (%s)', v_check); END IF;
    EXECUTE v_sql;
  END LOOP;
END $$;
