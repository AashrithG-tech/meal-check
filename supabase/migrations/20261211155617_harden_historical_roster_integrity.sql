BEGIN;

-- =====================================================
-- 1. EXPLICIT ROSTER INTEGRITY STATUS
-- =====================================================

ALTER TABLE public.hostel_meal_sessions
    ADD COLUMN roster_status TEXT NOT NULL
        DEFAULT 'legacy_unknown';

ALTER TABLE public.hostel_meal_sessions
    ADD CONSTRAINT hostel_meal_roster_status_valid
        CHECK (
            roster_status IN (
                              'captured',
                              'legacy_unknown',
                              'late_unavailable'
                )
            );

-- Preserve valid snapshots.

UPDATE public.hostel_meal_sessions
SET roster_status = 'captured'
WHERE roster_captured_at IS NOT NULL
  AND roster_captured_at < declaration_cutoff;


-- Identify unreliable historical snapshots.
-- Preserve the underlying participant records.

UPDATE public.hostel_meal_sessions
SET
    roster_status = 'legacy_unknown',
    roster_captured_at = NULL
WHERE roster_captured_at IS NOT NULL
  AND roster_captured_at >= declaration_cutoff;


-- =====================================================
-- 2. SAFE ROSTER CAPTURE
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.capture_new_session_roster()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_capture_time TIMESTAMPTZ;
BEGIN

    v_capture_time := clock_timestamp();


    -- Never reconstruct a complete historical roster
    -- after the original declaration deadline.

    IF v_capture_time >= NEW.declaration_cutoff THEN

UPDATE public.hostel_meal_sessions

SET
    roster_status = 'late_unavailable',
    roster_captured_at = NULL

WHERE id = NEW.id;

RETURN NEW;

END IF;


    -- Capture the currently eligible student population.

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

SET
    roster_status = 'captured',
    roster_captured_at = v_capture_time

WHERE id = NEW.id;

RETURN NEW;

END;
$$;


-- =====================================================
-- 3. ENFORCE ROSTER MEMBERSHIP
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
    v_roster_status TEXT;
BEGIN

SELECT
    s.roster_captured_at,
    s.roster_status

INTO
    v_captured_at,
    v_roster_status

FROM public.hostel_meal_sessions s

WHERE s.id = NEW.session_id;


IF NOT FOUND THEN

        RAISE EXCEPTION
            'Invalid meal session'
            USING ERRCODE = '22023';

END IF;


    -- Newly generated late sessions cannot establish
    -- reliable student eligibility.

    IF v_roster_status = 'late_unavailable' THEN

        RAISE EXCEPTION
            'Meal roster unavailable because the session was generated after its declaration deadline'
            USING ERRCODE = '55000';

END IF;


    -- Verified rosters require existing membership.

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


    -- Preserve recorded participants in legacy sessions
    -- without claiming a complete historical roster.

    IF v_roster_status = 'legacy_unknown'
       AND v_captured_at IS NULL
    THEN

        INSERT INTO public.hostel_meal_session_students (
            session_id,
            student_id
        )
        VALUES (
            NEW.session_id,
            NEW.student_id
        )
        ON CONFLICT (
            session_id,
            student_id
        )
        DO NOTHING;

END IF;

RETURN NEW;

END;
$$;


-- =====================================================
-- 4. PRESERVE FUNCTION SECURITY
-- =====================================================

REVOKE ALL ON FUNCTION
    public.capture_new_session_roster()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.validate_session_roster_membership()
    FROM PUBLIC, anon, authenticated;

COMMIT;