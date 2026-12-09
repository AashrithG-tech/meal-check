\set ON_ERROR_STOP on

BEGIN;

-- Internal attendance engine test wrapper
-- Exists only inside this rolled-back test transaction.

CREATE FUNCTION public.test_only_check_in_hostel_meal(
    p_session_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.check_in_hostel_meal(p_session_id);
END;
$$;

REVOKE ALL ON FUNCTION
    public.test_only_check_in_hostel_meal(UUID)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.test_only_check_in_hostel_meal(UUID)
TO authenticated;



-- Create temporary test fixtures.
-- All changes are rolled back after testing.

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_other_institution UUID;
    v_other_hostel UUID;

    v_student UUID :=
        '10000000-0000-4000-8000-000000000001';

    v_admin UUID :=
        '10000000-0000-4000-8000-000000000002';

    v_other_student UUID :=
        '10000000-0000-4000-8000-000000000003';

BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
    'Isolated Regression Institution',
    'operations-regression',
    'Asia/Kolkata'
)
RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
    v_institution,
    'Isolated Regression Hostel',
    'REGRESSION-01'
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

INSERT INTO public.institutions (
    name, slug
)
VALUES (
           'Test Institution B',
           'test-institution-b'
       )
    RETURNING id INTO v_other_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_other_institution,
           'Test Hostel B',
           'TEST-B'
       )
    RETURNING id INTO v_other_hostel;

INSERT INTO auth.users (
    id, aud, role, email, created_at, updated_at
)
VALUES
    (
        v_student,
        'authenticated',
        'authenticated',
        'test-student@mealcheck.example',
        NOW(), NOW()
    ),
    (
        v_admin,
        'authenticated',
        'authenticated',
        'test-admin@mealcheck.example',
        NOW(), NOW()
    ),
    (
        v_other_student,
        'authenticated',
        'authenticated',
        'test-student-b@mealcheck.example',
        NOW(), NOW()
    );

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id,
    hostel_id
)
VALUES
    (
        v_student,
        'Test Student A',
        'TEST-001',
        'student',
        v_institution,
        v_hostel
    ),
    (
        v_admin,
        'Test Administrator A',
        NULL,
        'admin',
        v_institution,
        v_hostel
    ),
    (
        v_other_student,
        'Test Student B',
        'TEST-002',
        'student',
        v_other_institution,
        v_other_hostel
    );

-- Create a temporary open declaration window.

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
           (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
           NOW() + INTERVAL '30 minutes',
           NOW() + INTERVAL '60 minutes',
           NOW() + INTERVAL '120 minutes'
       )
    ON CONFLICT (hostel_id, meal_id, meal_date)
    DO UPDATE SET
    declaration_cutoff = EXCLUDED.declaration_cutoff,
               service_start = EXCLUDED.service_start,
               service_end = EXCLUDED.service_end,
               manual_phase = 'open';

RAISE NOTICE 'PASS: Test fixtures created';

END;
$$;


-- Simulate authenticated student A.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '10000000-0000-4000-8000-000000000001',
               TRUE
       );


-- Test 1: Successful declaration.

DO $$
DECLARE
v_session UUID;
BEGIN

SELECT id INTO STRICT v_session
FROM public.hostel_meal_sessions
WHERE hostel_id = public.current_hostel_id()
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

PERFORM public.declare_hostel_meal(
        v_session, 'eating'
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE session_id = v_session
          AND student_id = auth.uid()
          AND status = 'eating'
    ) THEN
        RAISE EXCEPTION 'FAIL: Declaration not saved';
END IF;

    RAISE NOTICE 'PASS: Meal declaration saved';

    -- Test 2: Change declaration.

    PERFORM public.declare_hostel_meal(
        v_session, 'skipping'
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE session_id = v_session
          AND student_id = auth.uid()
          AND status = 'skipping'
    ) THEN
        RAISE EXCEPTION 'FAIL: Declaration not updated';
END IF;

    RAISE NOTICE 'PASS: Declaration updated';

    PERFORM public.declare_hostel_meal(
        v_session, 'eating'
    );

    -- Test 3: Reject premature attendance.

BEGIN

        PERFORM public.test_only_check_in_hostel_meal(v_session);

        RAISE EXCEPTION 'FAIL: Early attendance accepted';

EXCEPTION
        WHEN raise_exception THEN
            IF SQLERRM <> 'Attendance window is closed' THEN
                RAISE;
END IF;

            RAISE NOTICE 'PASS: Early attendance blocked';
END;

    -- Test 4: Reject direct attendance modification.

BEGIN

UPDATE public.hostel_meal_responses
SET checked_in = TRUE
WHERE session_id = v_session;

RAISE EXCEPTION 'FAIL: Direct update accepted';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'PASS: Direct update blocked';
END;

    -- Test 5: Student cannot access admin controls.

BEGIN

        PERFORM public.set_hostel_meal_phase(
            v_session, 'closed'
        );

        RAISE EXCEPTION 'FAIL: Student accessed admin controls';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'PASS: Student admin access blocked';
END;

END;
$$;


-- Prepare an active meal service window.

RESET ROLE;

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff = NOW() - INTERVAL '60 minutes',
    service_start = NOW() - INTERVAL '30 minutes',
    service_end = NOW() + INTERVAL '60 minutes'
WHERE hostel_id = (
    SELECT hostel_id
    FROM public.profiles
    WHERE id = '10000000-0000-4000-8000-000000000001'
    )
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;


-- Resume student identity.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '10000000-0000-4000-8000-000000000001',
               TRUE
       );


-- Test 6: Successful attendance.

DO $$
DECLARE
v_session UUID;
BEGIN

SELECT id INTO STRICT v_session
FROM public.hostel_meal_sessions
WHERE hostel_id = public.current_hostel_id()
  AND meal_id = 'dinner'
  AND meal_date =
    (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

PERFORM public.test_only_check_in_hostel_meal(v_session);

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE session_id = v_session
          AND student_id = auth.uid()
          AND checked_in = TRUE
          AND checked_in_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'FAIL: Attendance not recorded';
END IF;

    RAISE NOTICE 'PASS: Attendance recorded';

    -- Test 7: Duplicate attendance blocked.

BEGIN

        PERFORM public.test_only_check_in_hostel_meal(v_session);

        RAISE EXCEPTION 'FAIL: Duplicate attendance accepted';

EXCEPTION
        WHEN raise_exception THEN

            IF SQLERRM <>
                'Meal not confirmed or attendance already recorded'
            THEN
                RAISE;
END IF;

            RAISE NOTICE 'PASS: Duplicate attendance blocked';

END;

    -- Test 8: Declaration after cutoff blocked.

BEGIN

        PERFORM public.declare_hostel_meal(
            v_session, 'skipping'
        );

        RAISE EXCEPTION 'FAIL: Late declaration accepted';

EXCEPTION
        WHEN raise_exception THEN

            IF SQLERRM <> 'Meal declarations are closed' THEN
                RAISE;
END IF;

            RAISE NOTICE 'PASS: Late declaration blocked';

END;

END;
$$;


-- Test 9: Cross-institution data isolation.

SELECT set_config(
               'request.jwt.claim.sub',
               '10000000-0000-4000-8000-000000000003',
               TRUE
       );

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE student_id =
            '10000000-0000-4000-8000-000000000001'
    ) THEN
        RAISE EXCEPTION 'FAIL: Cross-institution data exposed';
END IF;

    RAISE NOTICE 'PASS: Cross-institution response hidden';

END;
$$;


-- Test 10: Administrator visibility.

SELECT set_config(
               'request.jwt.claim.sub',
               '10000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE student_id =
            '10000000-0000-4000-8000-000000000001'
          AND checked_in = TRUE
    ) THEN
        RAISE EXCEPTION 'FAIL: Admin cannot view attendance';
END IF;

    RAISE NOTICE 'PASS: Administrator can view attendance';

    IF EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id =
            '10000000-0000-4000-8000-000000000003'
    ) THEN
        RAISE EXCEPTION 'FAIL: Foreign student exposed';
END IF;

    RAISE NOTICE 'PASS: Foreign institution student hidden';

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 'SUCCESS: All MealCheck functional tests passed.'

-- MealCheck TAP compatibility
\echo 1..1
\echo ok 1 - meal_operations SQL assertions completed
