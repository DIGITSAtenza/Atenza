-- ============================================================================
-- Migration 052: Analytics workspace isolation, permissions & Manila dates
-- Hardens public.analytics_data() so it:
--   1. Requires an active user, active org membership, and active organization.
--   2. Scopes every query strictly to the caller's active workspace (org_id),
--      including for super-admins and student personal attendance summaries.
--   3. Blocks both Class Representatives and Year Representatives who do not
--      hold a higher officer/admin role.
--   4. Returns org-wide breakdowns only to active admin-tier / DIGITS officers,
--      keeping arrays empty for regular students.
--   5. Buckets the 14-day daily scan series by Manila-local attendance_date.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.analytics_data()
  RETURNS jsonb
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
DECLARE
  v_profile_id  int;
  v_org         int;
  v_student_id  text;
  v_is_admin    boolean := false;
  v_is_officer  boolean := false;
  v_is_rep_only boolean := false;
  v_today       date := (now() AT TIME ZONE 'Asia/Manila')::date;
  v_events      jsonb := '[]'::jsonb;
  v_sections    jsonb := '[]'::jsonb;
  v_daily       jsonb := '[]'::jsonb;
  v_sessions    jsonb := '[]'::jsonb;
  v_personal    jsonb := NULL;
BEGIN
  SELECT u.id, u.org_id, u.student_id
    INTO v_profile_id, v_org, v_student_id
  FROM public.users u
  JOIN public.memberships m
    ON m.user_id = u.id
   AND m.org_id = u.org_id
   AND m.status = 'active'
  JOIN public.organizations o
    ON o.id = u.org_id
   AND o.is_active = true
  WHERE u.id = public.current_profile_id()
    AND u.is_active = 1;

  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Active organization membership required';
  END IF;

  v_is_admin := public.current_is_admin();

  v_is_officer := v_is_admin OR EXISTS (
    SELECT 1
    FROM public.officer_roles r
    WHERE r.user_id = v_profile_id
      AND r.org_id = v_org
      AND r.is_active = 1
      AND r.role NOT IN ('Class Representative', 'Year Representative')
  );

  v_is_rep_only := NOT v_is_officer AND EXISTS (
    SELECT 1
    FROM public.officer_roles r
    WHERE r.user_id = v_profile_id
      AND r.org_id = v_org
      AND r.is_active = 1
      AND r.role IN ('Class Representative', 'Year Representative')
  );

  IF v_is_rep_only THEN
    RAISE EXCEPTION 'Representatives only have scanner access';
  END IF;

  IF v_is_officer THEN
    SELECT COALESCE(jsonb_agg(x ORDER BY x.event_date ASC, x.event_id ASC), '[]'::jsonb)
      INTO v_events
    FROM (
      SELECT e.event_id,
             e.event_name,
             e.event_date,
             COUNT(a.id) AS scans,
             COALESCE(SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END), 0) AS present,
             COALESCE(SUM(CASE WHEN a.status = 'Late' THEN 1 ELSE 0 END), 0) AS late
      FROM public.events e
      LEFT JOIN public.attendance a
        ON a.event_id = e.event_id
       AND a.org_id = e.org_id
      WHERE e.org_id = v_org
      GROUP BY e.event_id, e.event_name, e.event_date
    ) x;

    SELECT COALESCE(jsonb_agg(x ORDER BY x.cnt DESC, x.section ASC), '[]'::jsonb)
      INTO v_sections
    FROM (
      SELECT section,
             COUNT(*) AS cnt,
             COALESCE(SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END), 0) AS present
      FROM public.attendance
      WHERE org_id = v_org
        AND section IS NOT NULL
      GROUP BY section
      ORDER BY cnt DESC, section ASC
      LIMIT 10
    ) x;

    SELECT COALESCE(jsonb_agg(x ORDER BY x.d ASC), '[]'::jsonb)
      INTO v_daily
    FROM (
      SELECT to_char(attendance_date, 'YYYY-MM-DD') AS d,
             COUNT(*)::int AS cnt
      FROM public.attendance
      WHERE org_id = v_org
        AND attendance_date >= (v_today - 13)
        AND attendance_date <= v_today
      GROUP BY attendance_date
    ) x;

    SELECT COALESCE(jsonb_agg(x ORDER BY x.session_type ASC), '[]'::jsonb)
      INTO v_sessions
    FROM (
      SELECT session_type,
             COUNT(*) AS cnt,
             COALESCE(SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END), 0) AS present,
             COALESCE(SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END), 0) AS late
      FROM public.attendance
      WHERE org_id = v_org
      GROUP BY session_type
    ) x;
  ELSE
    SELECT jsonb_build_object(
      'total', COUNT(*),
      'present', COALESCE(SUM(CASE WHEN overall_status = 'Present' THEN 1 ELSE 0 END), 0)
    )
      INTO v_personal
    FROM public.attendance_summary
    WHERE org_id = v_org
      AND student_id = v_student_id;
  END IF;

  RETURN jsonb_build_object(
    'events',     v_events,
    'sections',   v_sections,
    'daily',      v_daily,
    'sessions',   v_sessions,
    'personal',   v_personal,
    'is_officer', v_is_officer
  );
END;
$function$;

COMMIT;
