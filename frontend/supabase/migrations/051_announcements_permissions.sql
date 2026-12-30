-- ============================================================================
-- Migration 051: Announcements permission alignment & input hardening
-- Aligns can_post_announcements() with the UI rule (excludes Year & Class Reps,
-- requires active account, active membership, and active organization) and
-- validates title, message, priority, and org-scoped event ownership in
-- create_announcement().
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.can_post_announcements()
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
      SELECT 1
      FROM public.users u
      JOIN public.memberships m
        ON m.user_id = u.id
       AND m.org_id = u.org_id
       AND m.status = 'active'
      JOIN public.organizations o
        ON o.id = u.org_id
       AND o.is_active = true
      WHERE u.id = public.current_profile_id()
        AND u.is_active = 1
        AND (
          public.current_is_admin()
          OR EXISTS (
            SELECT 1
            FROM public.officer_roles r
            WHERE r.user_id = u.id
              AND r.org_id = u.org_id
              AND r.is_active = 1
              AND r.role NOT IN ('Class Representative', 'Year Representative')
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.create_announcement(
  p_event_id text,
  p_title text,
  p_message text DEFAULT NULL::text,
  p_priority text DEFAULT 'normal'::text
)
  RETURNS public.announcements
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
AS $function$
DECLARE
  v_profile_id int := public.current_profile_id();
  v_org        int := public.current_org_id();
  v_event_id   text := btrim(COALESCE(p_event_id, ''));
  v_title      text := btrim(COALESCE(p_title, ''));
  v_message    text := NULLIF(btrim(COALESCE(p_message, '')), '');
  v_priority   text := lower(btrim(COALESCE(p_priority, 'normal')));
  v_ann_id     text;
  v_row        public.announcements%ROWTYPE;
BEGIN
  IF NOT public.can_post_announcements() THEN
    RAISE EXCEPTION 'Officer access required';
  END IF;
  IF v_event_id = '' THEN
    RAISE EXCEPTION 'Event is required';
  END IF;
  IF v_title = '' THEN
    RAISE EXCEPTION 'Title is required';
  END IF;
  IF char_length(v_title) > 160 THEN
    RAISE EXCEPTION 'Title must be 160 characters or fewer';
  END IF;
  IF v_message IS NOT NULL AND char_length(v_message) > 2000 THEN
    RAISE EXCEPTION 'Message must be 2000 characters or fewer';
  END IF;
  IF v_priority NOT IN ('normal', 'high', 'urgent') THEN
    RAISE EXCEPTION 'Invalid announcement priority';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.events WHERE event_id = v_event_id AND org_id = v_org
  ) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  v_ann_id := 'ANN-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(md5(random()::text), 1, 2));

  INSERT INTO public.announcements (announcement_id, event_id, title, message, priority, created_by, org_id)
  VALUES (v_ann_id, v_event_id, v_title, v_message, v_priority, v_profile_id, v_org)
  RETURNING * INTO v_row;

  INSERT INTO public.notifications (user_id, type, title, message, link, org_id)
  SELECT u.id, 'announcement', v_title, COALESCE(v_message, ''), '/announcements', v_org
  FROM public.users u
  WHERE u.is_active = 1
    AND u.id <> v_profile_id
    AND EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.user_id = u.id AND m.org_id = v_org AND m.status = 'active'
    );

  INSERT INTO public.audit_logs (user_id, action, details, org_id)
  VALUES (v_profile_id, 'create_announcement', v_ann_id || ' for ' || v_event_id, v_org);

  RETURN v_row;
END;
$function$;

COMMIT;
