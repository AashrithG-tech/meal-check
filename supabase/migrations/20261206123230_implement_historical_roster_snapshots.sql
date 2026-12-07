-- MealCheck Phase 13
-- Historical roster snapshots and schedule consistency

BEGIN;

-- =====================================================
-- 1. HISTORICAL SESSION ROSTER
-- =====================================================

CREATE TABLE public.hostel_meal_session_students (
                                                     session_id UUID NOT NULL
                                                         REFERENCES public.hostel_meal_sessions(id)
                                                             ON DELETE RESTRICT,

                                                     student_id UUID NOT NULL
                                                         REFERENCES public.profiles(id)
                                                             ON DELETE RESTRICT,

                                                     captured_at TIMESTAMPTZ NOT NULL
                                                         DEFAULT NOW(),

                                                     PRIMARY KEY (session_id, student_id)
);

CREATE INDEX hostel_session_students_student_idx
    ON public.hostel_meal_session_students(student_id);

ALTER TABLE public.hostel_meal_session_students
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL
    ON public.hostel_meal_session_students
    FROM PUBLIC, anon, authenticated;

GRANT SELECT
    ON public.hostel_meal_session_students
    TO authenticated;

CREATE POLICY "Read authorized session roster"
ON public.hostel_meal_session_students
FOR SELECT
               TO authenticated
               USING (
               (
               student_id = auth.uid()
               AND public.current_institution_id() IS NOT NULL
               )
               OR
               (
               public.is_admin()
               AND EXISTS (
               SELECT 1
               FROM public.hostel_meal_sessions s
               WHERE s.id = session_id
               AND public.can_access_hostel(s.hostel_id)
               )
               )
               );

ALTER TABLE public.hostel_meal_sessions
    ADD COLUMN roster_captured_at TIMESTAMPTZ;


-- =====================================================
-- 2. AUTOMATIC ROSTER CAPTURE
-- =====================================================

CREATE OR REPLACE FUNCTION public.capture_new_session_roster()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
INSERT INTO public.hostel_meal_session_students (
    session_id,
    student_id
)
SELECT
    NEW.id,
    p.id
FROM public.profiles p
         JOIN public.hostels h
              ON h.id = NEW.hostel_id
                  AND h.institution_id = p.institution_id
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE p.hostel_id = NEW.hostel_id
  AND p.role = 'student'
  AND p.is_active = TRUE
  AND h.is_active = TRUE
  AND i.is_active = TRUE;

UPDATE public.hostel_meal_sessions
SET roster_captured_at = clock_timestamp()
WHERE id = NEW.id;

RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_new_session_roster()
    FROM PUBLIC, anon, authenticated;

CREATE TRIGGER capture_session_roster_after_insert
    AFTER INSERT ON public.hostel_meal_sessions
    FOR EACH ROW
    EXECUTE FUNCTION public.capture_new_session_roster();


-- =====================================================
-- 3. PRESERVE EXISTING RECORDED PARTICIPANTS
-- =====================================================

INSERT INTO public.hostel_meal_session_students (
    session_id,
    student_id
)
SELECT
    r.session_id,
    r.student_id
FROM public.hostel_meal_responses r
    ON CONFLICT (session_id, student_id)
DO NOTHING;


-- =====================================================
-- 4. VALIDATE SESSION ROSTER MEMBERSHIP
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.validate_session_roster_membership()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_captured_at TIMESTAMPTZ;
BEGIN
SELECT s.roster_captured_at
INTO v_captured_at
FROM public.hostel_meal_sessions s
WHERE s.id = NEW.session_id;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid meal session';
END IF;

    IF v_captured_at IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.hostel_meal_session_students st
           WHERE st.session_id = NEW.session_id
             AND st.student_id = NEW.student_id
       )
    THEN
        RAISE EXCEPTION
            'Student is not eligible for this meal session'
            USING ERRCODE = '42501';
END IF;

    -- Preserve new responses to older sessions
    -- whose complete original roster is unknown.

    IF v_captured_at IS NULL THEN
        INSERT INTO public.hostel_meal_session_students (
            session_id,
            student_id
        )
        VALUES (
            NEW.session_id,
            NEW.student_id
        )
        ON CONFLICT (session_id, student_id)
        DO NOTHING;
END IF;

RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
    public.validate_session_roster_membership()
    FROM PUBLIC, anon, authenticated;

CREATE TRIGGER validate_meal_response_roster
    BEFORE INSERT OR UPDATE
                         ON public.hostel_meal_responses
                         FOR EACH ROW
                         EXECUTE FUNCTION public.validate_session_roster_membership();


-- =====================================================
-- 5. SAFE DAILY SESSION GENERATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.ensure_hostel_meal_sessions(
    p_hostel_id UUID,
    p_meal_date DATE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_timezone TEXT;
    v_today DATE;
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'mealcheck-schedule:' || p_hostel_id::TEXT,
            0
        )
    );

SELECT i.timezone
INTO v_timezone
FROM public.hostels h
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE h.id = p_hostel_id
  AND h.is_active = TRUE
  AND i.is_active = TRUE;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive hostel';
END IF;

    v_today := (
        clock_timestamp() AT TIME ZONE v_timezone
    )::DATE;

    IF p_meal_date IS DISTINCT FROM v_today THEN
        RAISE EXCEPTION
            'Only current-day sessions can be generated';
END IF;

INSERT INTO public.hostel_meal_sessions (
    hostel_id,
    meal_id,
    meal_date,
    declaration_cutoff,
    service_start,
    service_end
)
SELECT
    s.hostel_id,
    s.meal_id,
    p_meal_date,

    (p_meal_date + s.declaration_cutoff)
        AT TIME ZONE v_timezone,

    (p_meal_date + s.service_start)
        AT TIME ZONE v_timezone,

    (p_meal_date + s.service_end)
        AT TIME ZONE v_timezone

FROM public.hostel_meal_schedules s
WHERE s.hostel_id = p_hostel_id
  AND s.is_enabled = TRUE

    ON CONFLICT (hostel_id, meal_id, meal_date)
    DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION
    public.ensure_hostel_meal_sessions(UUID, DATE)
    FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 6. SAFE RECURRING SCHEDULE UPDATES
-- =====================================================

CREATE OR REPLACE FUNCTION public.update_hostel_meal_schedule(
    p_hostel_id UUID,
    p_meal_id TEXT,
    p_declaration_cutoff TIME,
    p_service_start TIME,
    p_service_end TIME
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_timezone TEXT;
    v_today DATE;
BEGIN
    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

    IF p_meal_id IS NULL
       OR p_meal_id NOT IN (
           'breakfast',
           'lunch',
           'dinner'
       )
    THEN
        RAISE EXCEPTION 'Invalid meal type';
END IF;

    IF p_declaration_cutoff IS NULL
       OR p_service_start IS NULL
       OR p_service_end IS NULL
       OR NOT (
           p_declaration_cutoff < p_service_start
           AND p_service_start < p_service_end
       )
    THEN
        RAISE EXCEPTION 'Invalid meal timings';
END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'mealcheck-schedule:' || p_hostel_id::TEXT,
            0
        )
    );

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

SELECT i.timezone
INTO v_timezone
FROM public.hostels h
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE h.id = p_hostel_id;

v_today := (
        clock_timestamp() AT TIME ZONE v_timezone
    )::DATE;

    -- Preserve today's original meal sessions.

    PERFORM public.ensure_hostel_meal_sessions(
        p_hostel_id,
        v_today
    );

    -- Update recurring timings for future sessions.

UPDATE public.hostel_meal_schedules
SET
    declaration_cutoff = p_declaration_cutoff,
    service_start = p_service_start,
    service_end = p_service_end,
    updated_at = clock_timestamp()
WHERE hostel_id = p_hostel_id
  AND meal_id = p_meal_id;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Meal schedule not initialized';
END IF;
END;
$$;

REVOKE ALL ON FUNCTION
    public.update_hostel_meal_schedule(
    UUID, TEXT, TIME, TIME, TIME
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.update_hostel_meal_schedule(
        UUID, TEXT, TIME, TIME, TIME
    )
TO authenticated;


-- =====================================================
-- 7. SNAPSHOT-BASED MEAL ANALYTICS
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_hostel_meal_analytics(
    p_hostel_id UUID,
    p_buffer_percent INTEGER DEFAULT 5
)
RETURNS TABLE (
    session_id UUID,
    meal_id TEXT,
    meal_date DATE,
    phase TEXT,
    attendance_open BOOLEAN,
    total_students BIGINT,
    confirmed_students BIGINT,
    skipping_students BIGINT,
    pending_students BIGINT,
    checked_in_students BIGINT,
    awaiting_checkin BIGINT,
    no_show_students BIGINT,
    recommended_portions BIGINT,
    potential_portions_saved BIGINT,
    attendance_rate NUMERIC
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel analytics'
            USING ERRCODE = '42501';
END IF;

    IF p_buffer_percent IS NULL
       OR p_buffer_percent NOT BETWEEN 0 AND 100
    THEN
        RAISE EXCEPTION 'Invalid preparation buffer';
END IF;

RETURN QUERY

    WITH meal_states AS MATERIALIZED (
        SELECT *
        FROM public.get_hostel_meal_state(p_hostel_id)
    ),

    meal_counts AS (
        SELECT
            ms.session_id,
            ms.meal_id,
            ms.meal_date,
            ms.phase,
            ms.attendance_open,

            COUNT(st.student_id) AS total,

            COUNT(st.student_id) FILTER (
                WHERE r.status = 'eating'
            ) AS confirmed,

            COUNT(st.student_id) FILTER (
                WHERE r.status = 'skipping'
            ) AS skipping,

            COUNT(st.student_id) FILTER (
                WHERE r.status IS NULL
                   OR r.status = 'pending'
            ) AS pending,

            COUNT(st.student_id) FILTER (
                WHERE r.checked_in = TRUE
            ) AS attended

        FROM meal_states ms

        LEFT JOIN public.hostel_meal_session_students st
            ON st.session_id = ms.session_id

        LEFT JOIN public.hostel_meal_responses r
            ON r.session_id = ms.session_id
           AND r.student_id = st.student_id

        GROUP BY
            ms.session_id,
            ms.meal_id,
            ms.meal_date,
            ms.phase,
            ms.attendance_open
    ),

    calculated AS (
        SELECT
            mc.*,

            LEAST(
                mc.total,
                mc.confirmed +
                LEAST(
                    mc.pending,
                    CEIL(
                        mc.total *
                        p_buffer_percent / 100.0
                    )::BIGINT
                )
            ) AS recommended

        FROM meal_counts mc
    )

SELECT
    c.session_id,
    c.meal_id,
    c.meal_date,
    c.phase,
    c.attendance_open,

    CASE
        WHEN s.roster_captured_at IS NOT NULL
            THEN c.total
        ELSE NULL::BIGINT
        END,

    c.confirmed,
    c.skipping,

    CASE
        WHEN s.roster_captured_at IS NOT NULL
            THEN c.pending
        ELSE NULL::BIGINT
        END,

    c.attended,

    CASE
        WHEN c.phase <> 'closed'
            THEN GREATEST(
                c.confirmed - c.attended,
                0
                 )
        ELSE 0::BIGINT
        END,

    CASE
        WHEN c.phase = 'closed'
            THEN GREATEST(
                c.confirmed - c.attended,
                0
                 )
        ELSE 0::BIGINT
        END,

    CASE
        WHEN s.roster_captured_at IS NOT NULL
            THEN c.recommended
        ELSE NULL::BIGINT
        END,

    CASE
        WHEN s.roster_captured_at IS NOT NULL
            THEN GREATEST(
                c.total - c.recommended,
                0
                 )
        ELSE NULL::BIGINT
        END,

    CASE
        WHEN c.confirmed > 0
            THEN ROUND(
                c.attended * 100.0 / c.confirmed,
                2
                 )
        ELSE NULL::NUMERIC
END

FROM calculated c

    JOIN public.hostel_meal_sessions s
        ON s.id = c.session_id

    ORDER BY s.service_start;
END;
$$;

REVOKE ALL ON FUNCTION
    public.get_hostel_meal_analytics(UUID, INTEGER)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_hostel_meal_analytics(UUID, INTEGER)
TO authenticated;


-- =====================================================
-- 8. COMPLETE MIGRATION
-- =====================================================

COMMIT;