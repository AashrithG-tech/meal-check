\set ON_ERROR_STOP on

BEGIN;

-- =====================================================
-- 1. CREATE ISOLATED TEST ENVIRONMENT
-- =====================================================

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_user UUID;
    v_index INTEGER;
    v_utc_hour INTEGER;
    v_test_timezone TEXT;
BEGIN

    -- Choose a valid fixed-offset timezone so the test
    -- remains independent of the actual time of day.

    v_utc_hour := EXTRACT(
        HOUR FROM clock_timestamp() AT TIME ZONE 'UTC'
    )::INTEGER;

    v_test_timezone := CASE

        WHEN v_utc_hour = 0
            THEN 'Etc/UTC'

        WHEN v_utc_hour <= 12
            THEN 'Etc/GMT+' || v_utc_hour::TEXT

        ELSE
            'Etc/GMT-' || (24 - v_utc_hour)::TEXT

    END;

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Roster Test Institution',
           'roster-test',
           v_test_timezone
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code, capacity
)
VALUES (
           v_institution,
           'Roster Test Hostel',
           'ROSTER-01',
           100
       )
    RETURNING id INTO v_hostel;

INSERT INTO public.hostel_meal_schedules (
    hostel_id,
    meal_id,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES
    (v_hostel, 'breakfast', '06:30', '07:30', '09:30'),
    (v_hostel, 'lunch', '11:30', '12:30', '14:30'),
    (v_hostel, 'dinner', '18:30', '19:30', '21:30');

FOR v_index IN 1..3 LOOP

        v_user := (
            '50000000-0000-4000-8000-' ||
            lpad(v_index::TEXT, 12, '0')
        )::UUID;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_user,
           'authenticated',
           'authenticated',
           'roster-' || v_index || '@mealcheck.example',
           NOW(),
           NOW()
       );

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id,
    hostel_id,
    is_active
)
VALUES (
           v_user,
           'Roster User ' || v_index,
           CASE
               WHEN v_index = 1 THEN NULL
               ELSE 'ROSTER-' || v_index
               END,
           CASE
               WHEN v_index = 1 THEN 'admin'
               ELSE 'student'
               END,
           v_institution,
           v_hostel,
           v_index <> 3
       );

END LOOP;

    RAISE NOTICE 'PASS: Isolated roster fixtures created';
END;
$$;


-- =====================================================
-- 2. GENERATE SESSIONS AND VERIFY ROSTER
-- =====================================================

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '50000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
DECLARE
v_result RECORD;
    v_count INTEGER := 0;
BEGIN
FOR v_result IN
SELECT *
FROM public.get_hostel_meal_analytics(
             public.current_hostel_id(),
             5
     )
         LOOP
    IF v_result.total_students
            IS DISTINCT FROM 1::BIGINT
    THEN
    RAISE EXCEPTION 'FAIL: Initial roster count';
END IF;

        v_count := v_count + 1;
END LOOP;

    IF v_count <> 3 THEN
        RAISE EXCEPTION 'FAIL: Daily session generation';
END IF;

    RAISE NOTICE 'PASS: Three daily sessions generated';
    RAISE NOTICE 'PASS: Inactive students excluded from roster';
END;
$$;


-- =====================================================
-- 3. ACTIVATE STUDENT AFTER ROSTER CAPTURE
-- =====================================================

SELECT public.set_student_active(
               '50000000-0000-4000-8000-000000000003',
               TRUE
       );

DO $$
DECLARE
v_result RECORD;
BEGIN
SELECT *
INTO STRICT v_result
FROM public.get_hostel_meal_analytics(
    public.current_hostel_id(),
    5
    )
WHERE meal_id = 'dinner';

IF v_result.total_students
        IS DISTINCT FROM 1::BIGINT
    THEN
        RAISE EXCEPTION
            'FAIL: Late activation changed roster';
END IF;

    RAISE NOTICE
        'PASS: Late activation preserves captured roster';
END;
$$;


-- =====================================================
-- 4. VERIFY SCHEDULE CHANGES PRESERVE TODAY
-- =====================================================

DO $$
DECLARE
v_before RECORD;
    v_after RECORD;
BEGIN
SELECT *
INTO STRICT v_before
FROM public.get_hostel_meal_state(
    public.current_hostel_id()
    )
WHERE meal_id = 'breakfast';

PERFORM public.update_hostel_meal_schedule(
        public.current_hostel_id(),
        'breakfast',
        '07:00'::TIME,
        '08:00'::TIME,
        '10:00'::TIME
    );

SELECT *
INTO STRICT v_after
FROM public.get_hostel_meal_state(
    public.current_hostel_id()
    )
WHERE meal_id = 'breakfast';

IF v_before.session_id
            IS DISTINCT FROM v_after.session_id
       OR v_before.declaration_cutoff
            IS DISTINCT FROM v_after.declaration_cutoff
       OR v_before.service_start
            IS DISTINCT FROM v_after.service_start
       OR v_before.service_end
            IS DISTINCT FROM v_after.service_end
    THEN
        RAISE EXCEPTION
            'FAIL: Schedule update modified existing session';
END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_schedules
        WHERE hostel_id = public.current_hostel_id()
          AND meal_id = 'breakfast'
          AND declaration_cutoff = '07:00'::TIME
          AND service_start = '08:00'::TIME
          AND service_end = '10:00'::TIME
    ) THEN
        RAISE EXCEPTION
            'FAIL: Recurring schedule not updated';
END IF;

    RAISE NOTICE 'PASS: Existing session timings preserved';
    RAISE NOTICE 'PASS: Recurring schedule updated';
END;
$$;


-- =====================================================
-- 5. PREPARE OPEN DECLARATION WINDOW
-- =====================================================

RESET ROLE;

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff =
        clock_timestamp() + INTERVAL '30 minutes',
    service_start =
    clock_timestamp() + INTERVAL '60 minutes',
    service_end =
    clock_timestamp() + INTERVAL '120 minutes',
    manual_phase = 'open'
WHERE hostel_id = (
    SELECT hostel_id
    FROM public.profiles
    WHERE id =
    '50000000-0000-4000-8000-000000000001'
    )
  AND meal_id = 'dinner';


-- =====================================================
-- 6. BLOCK STUDENT OUTSIDE CAPTURED ROSTER
-- =====================================================

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '50000000-0000-4000-8000-000000000003',
               TRUE
       );

DO $$
DECLARE
v_session UUID;
BEGIN
SELECT session_id
INTO STRICT v_session
FROM public.get_hostel_meal_state(
    public.current_hostel_id()
    )
WHERE meal_id = 'dinner';

BEGIN
        PERFORM public.declare_hostel_meal(
            v_session,
            'eating'
        );

        RAISE EXCEPTION
            'FAIL: Student outside roster declared meal';

EXCEPTION
        WHEN insufficient_privilege THEN
            IF SQLERRM IS DISTINCT FROM
                'Student is not eligible for this meal session'
            THEN
                RAISE;
END IF;

            RAISE NOTICE
                'PASS: Student outside roster blocked';
END;
END;
$$;


-- =====================================================
-- 7. ALLOW ELIGIBLE STUDENT DECLARATION
-- =====================================================

SELECT set_config(
               'request.jwt.claim.sub',
               '50000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
DECLARE
v_session UUID;
BEGIN
SELECT session_id
INTO STRICT v_session
FROM public.get_hostel_meal_state(
    public.current_hostel_id()
    )
WHERE meal_id = 'dinner';

PERFORM public.declare_hostel_meal(
        v_session,
        'eating'
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE session_id = v_session
          AND student_id = auth.uid()
          AND status = 'eating'
    ) THEN
        RAISE EXCEPTION
            'FAIL: Eligible declaration not saved';
END IF;

    RAISE NOTICE 'PASS: Eligible student declaration saved';
END;
$$;


-- =====================================================
-- 8. INACTIVE HOSTEL SECURITY
-- =====================================================

RESET ROLE;

UPDATE public.hostels
SET is_active = FALSE
WHERE code = 'ROSTER-01'
  AND institution_id = (
    SELECT id
    FROM public.institutions
    WHERE slug = 'roster-test'
);

SET LOCAL ROLE authenticated;

DO $$
BEGIN
    IF public.current_hostel_id() IS NOT NULL THEN
        RAISE EXCEPTION
            'FAIL: Inactive hostel membership';
END IF;

    RAISE NOTICE 'PASS: Inactive hostel membership blocked';
END;
$$;


-- =====================================================
-- 9. INACTIVE INSTITUTION SECURITY
-- =====================================================

RESET ROLE;

UPDATE public.hostels
SET is_active = TRUE
WHERE code = 'ROSTER-01'
  AND institution_id = (
    SELECT id
    FROM public.institutions
    WHERE slug = 'roster-test'
);

UPDATE public.institutions
SET is_active = FALSE
WHERE slug = 'roster-test';

SET LOCAL ROLE authenticated;

DO $$
BEGIN
    IF public.current_institution_id() IS NOT NULL
       OR public.current_hostel_id() IS NOT NULL
    THEN
        RAISE EXCEPTION
            'FAIL: Inactive institution membership';
END IF;

    RAISE NOTICE
        'PASS: Inactive institution membership blocked';
END;
$$;


-- =====================================================
-- 10. CLEANUP
-- =====================================================

RESET ROLE;

ROLLBACK;

\echo 'SUCCESS: Historical roster and schedule tests passed.'
-- MealCheck TAP compatibility
\echo 1..1
\echo ok 1 - historical_roster SQL assertions completed
