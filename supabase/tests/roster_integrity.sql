\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;

    v_valid_session UUID;
    v_late_session UUID;

    v_student UUID :=
        'e0000000-0000-4000-8000-000000000001';

    v_now TIMESTAMPTZ := clock_timestamp();

BEGIN

    -- ================================================
    -- 1. ISOLATED FIXTURES
    -- ================================================

INSERT INTO public.institutions (
    name,
    slug,
    timezone
)
VALUES (
           'Roster Integrity Test',
           'roster-integrity-regression',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;


INSERT INTO public.hostels (
    institution_id,
    name,
    code,
    capacity
)
VALUES (
           v_institution,
           'Roster Integrity Hostel',
           'ROSTER-INTEGRITY-01',
           100
       )
    RETURNING id INTO v_hostel;


INSERT INTO auth.users (
    id,
    aud,
    role,
    email,
    created_at,
    updated_at
)
VALUES (
           v_student,
           'authenticated',
           'authenticated',
           'roster-integrity@mealcheck.example',
           NOW(),
           NOW()
       );


INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id,
    hostel_id
)
VALUES (
           v_student,
           'Roster Integrity Student',
           'ROSTER-INTEGRITY-001',
           'student',
           v_institution,
           v_hostel
       );


-- ================================================
-- 2. VALID FUTURE SESSION
-- ================================================

INSERT INTO public.hostel_meal_sessions (
    hostel_id,
    meal_id,
    meal_date,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES (
           v_hostel,
           'dinner',
           (v_now AT TIME ZONE 'Asia/Kolkata')::DATE,
           v_now + INTERVAL '30 minutes',
           v_now + INTERVAL '1 hour',
           v_now + INTERVAL '2 hours'
       )
    RETURNING id INTO v_valid_session;


IF NOT EXISTS (

        SELECT 1

        FROM public.hostel_meal_sessions

        WHERE id = v_valid_session
          AND roster_status = 'captured'
          AND roster_captured_at IS NOT NULL
          AND roster_captured_at < declaration_cutoff

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Valid roster capture';

END IF;

    RAISE NOTICE
        'PASS: Future session captures a valid roster';


    IF (
SELECT COUNT(*)

FROM public.hostel_meal_session_students

WHERE session_id = v_valid_session

    ) IS DISTINCT FROM 1::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Incorrect valid roster membership';

END IF;

    RAISE NOTICE
        'PASS: Eligible student captured';


    -- Verify normal response operations still work.

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status
)
VALUES (
           v_valid_session,
           v_student,
           'eating'
       );

RAISE NOTICE
        'PASS: Valid roster accepts eligible response';


    -- ================================================
    -- 3. LATE SESSION
    -- ================================================

INSERT INTO public.hostel_meal_sessions (
    hostel_id,
    meal_id,
    meal_date,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES (
           v_hostel,
           'breakfast',
           (v_now AT TIME ZONE 'Asia/Kolkata')::DATE,
           v_now - INTERVAL '2 hours',
           v_now - INTERVAL '1 hour',
           v_now + INTERVAL '30 minutes'
       )
    RETURNING id INTO v_late_session;


IF NOT EXISTS (

        SELECT 1

        FROM public.hostel_meal_sessions

        WHERE id = v_late_session
          AND roster_status = 'late_unavailable'
          AND roster_captured_at IS NULL

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Late roster incorrectly classified';

END IF;

    RAISE NOTICE
        'PASS: Late session marked unavailable';


    IF EXISTS (

        SELECT 1

        FROM public.hostel_meal_session_students

        WHERE session_id = v_late_session

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Late session fabricated roster';

END IF;

    RAISE NOTICE
        'PASS: No fabricated historical participants';


    -- ================================================
    -- 4. BLOCK LATE RESPONSE INSERTION
    -- ================================================

BEGIN

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status
)
VALUES (
           v_late_session,
           v_student,
           'eating'
       );

RAISE EXCEPTION
            'FAIL: Late session accepted response';

EXCEPTION
        WHEN SQLSTATE '55000' THEN

            RAISE NOTICE
                'PASS: Late session response blocked';

END;


    -- ================================================
    -- 5. PROTECT VERIFIED ROSTERS
    -- ================================================

UPDATE public.profiles
SET is_active = FALSE
WHERE id = v_student;


IF NOT EXISTS (

        SELECT 1

        FROM public.hostel_meal_session_students

        WHERE session_id = v_valid_session
          AND student_id = v_student

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Historical membership removed';

END IF;

    RAISE NOTICE
        'PASS: Student deactivation preserves historical roster';


    -- ================================================
    -- 6. INTERNAL FUNCTION SECURITY
    -- ================================================

    IF has_function_privilege(
        'authenticated',
        'public.capture_new_session_roster()',
        'EXECUTE'
    )

    OR has_function_privilege(
        'authenticated',
        'public.validate_session_roster_membership()',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Internal roster functions exposed';

END IF;

    RAISE NOTICE
        'PASS: Internal roster functions protected';

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - historical roster integrity assertions completed