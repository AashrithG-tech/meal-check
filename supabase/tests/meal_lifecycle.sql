\set ON_ERROR_STOP on

BEGIN;

-- =====================================================
-- 1. ISOLATED TEST FIXTURES
-- =====================================================

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_session UUID;
    v_completed_session UUID;

    v_admin UUID :=
        'd0000000-0000-4000-8000-000000000001';

    v_student UUID :=
        'd0000000-0000-4000-8000-000000000002';

    v_now TIMESTAMPTZ := clock_timestamp();

BEGIN

INSERT INTO public.institutions (
    name,
    slug,
    timezone
)
VALUES (
           'Lifecycle Test Institution',
           'lifecycle-regression',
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
           'Lifecycle Test Hostel',
           'LIFECYCLE-01',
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
VALUES
    (
        v_admin,
        'authenticated',
        'authenticated',
        'lifecycle-admin@mealcheck.example',
        NOW(),
        NOW()
    ),
    (
        v_student,
        'authenticated',
        'authenticated',
        'lifecycle-student@mealcheck.example',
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
VALUES
    (
        v_admin,
        'Lifecycle Administrator',
        NULL,
        'admin',
        v_institution,
        v_hostel
    ),
    (
        v_student,
        'Lifecycle Student',
        'LIFECYCLE-001',
        'student',
        v_institution,
        v_hostel
    );


-- Future meal with open declarations.

INSERT INTO public.hostel_meal_sessions (
    hostel_id,
    meal_id,
    meal_date,
    declaration_cutoff,
    service_start,
    service_end,
    manual_phase
)
VALUES (
           v_hostel,
           'dinner',
           (v_now AT TIME ZONE 'Asia/Kolkata')::DATE,
           v_now + INTERVAL '30 minutes',
           v_now + INTERVAL '1 hour',
           v_now + INTERVAL '2 hours',
           'open'
       )
    RETURNING id INTO v_session;


-- Completed meal whose stored phase is still open.

INSERT INTO public.hostel_meal_sessions (
    hostel_id,
    meal_id,
    meal_date,
    declaration_cutoff,
    service_start,
    service_end,
    manual_phase
)
VALUES (
           v_hostel,
           'breakfast',
           (v_now AT TIME ZONE 'Asia/Kolkata')::DATE,
           v_now - INTERVAL '4 hours',
           v_now - INTERVAL '3 hours',
           v_now - INTERVAL '2 hours',
           'open'
       )
    RETURNING id INTO v_completed_session;


PERFORM set_config(
        'mealcheck.lifecycle_session',
        v_session::TEXT,
        TRUE
    );

    PERFORM set_config(
        'mealcheck.lifecycle_completed',
        v_completed_session::TEXT,
        TRUE
    );


    RAISE NOTICE
        'PASS: Lifecycle fixtures created';

END;
$$;


-- =====================================================
-- 2. AUTHENTICATE AS ADMINISTRATOR
-- =====================================================

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               'd0000000-0000-4000-8000-000000000001',
               TRUE
       );


DO $$
DECLARE
v_session UUID :=
        current_setting(
            'mealcheck.lifecycle_session'
        )::UUID;

    v_completed UUID :=
        current_setting(
            'mealcheck.lifecycle_completed'
        )::UUID;

    v_updated_at TIMESTAMPTZ;

BEGIN

    -- TEST 1: Open to locked.

    PERFORM public.set_hostel_meal_phase(
        v_session,
        'locked'
    );

    IF (
SELECT manual_phase
FROM public.hostel_meal_sessions
WHERE id = v_session
    ) IS DISTINCT FROM 'locked'
    THEN

    RAISE EXCEPTION
    'FAIL: Manual locking';

END IF;

    RAISE NOTICE
        'PASS: Open meal can be locked';


    -- TEST 2: Reopen before declaration deadline.

    PERFORM public.set_hostel_meal_phase(
        v_session,
        'open'
    );

    IF (
SELECT manual_phase
FROM public.hostel_meal_sessions
WHERE id = v_session
    ) IS DISTINCT FROM 'open'
    THEN

    RAISE EXCEPTION
    'FAIL: Reopen before cutoff';

END IF;

    RAISE NOTICE
        'PASS: Locked meal reopened before cutoff';


    -- TEST 3: Invalid phase rejected.

BEGIN

        PERFORM public.set_hostel_meal_phase(
            v_session,
            'invalid'
        );

        RAISE EXCEPTION
            'FAIL: Invalid phase accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Invalid phase rejected';

END;


    -- TEST 4: Completed meal cannot reopen.

BEGIN

        PERFORM public.set_hostel_meal_phase(
            v_completed,
            'open'
        );

        RAISE EXCEPTION
            'FAIL: Completed meal reopened';

EXCEPTION
        WHEN SQLSTATE '55000' THEN

            RAISE NOTICE
                'PASS: Completed meal cannot reopen';

END;


    -- TEST 5: Completed meal cannot be locked.

BEGIN

        PERFORM public.set_hostel_meal_phase(
            v_completed,
            'locked'
        );

        RAISE EXCEPTION
            'FAIL: Completed meal locked';

EXCEPTION
        WHEN SQLSTATE '55000' THEN

            RAISE NOTICE
                'PASS: Completed meal cannot be locked';

END;


    -- TEST 6: Manual closure.

    PERFORM public.set_hostel_meal_phase(
        v_session,
        'closed'
    );

    IF (
SELECT manual_phase
FROM public.hostel_meal_sessions
WHERE id = v_session
    ) IS DISTINCT FROM 'closed'
    THEN

    RAISE EXCEPTION
    'FAIL: Manual closure';

END IF;

    RAISE NOTICE
        'PASS: Manual meal closure';


    -- TEST 7: Closed meal cannot reopen.

BEGIN

        PERFORM public.set_hostel_meal_phase(
            v_session,
            'open'
        );

        RAISE EXCEPTION
            'FAIL: Closed session reopened';

EXCEPTION
        WHEN SQLSTATE '55000' THEN

            RAISE NOTICE
                'PASS: Closed session cannot reopen';

END;


    -- TEST 8: Closed meal cannot return to locked.

BEGIN

        PERFORM public.set_hostel_meal_phase(
            v_session,
            'locked'
        );

        RAISE EXCEPTION
            'FAIL: Closed session returned to locked';

EXCEPTION
        WHEN SQLSTATE '55000' THEN

            RAISE NOTICE
                'PASS: Closed session cannot return to locked';

END;


    -- TEST 9: Repeated closure is idempotent.

SELECT updated_at
INTO STRICT v_updated_at
FROM public.hostel_meal_sessions
WHERE id = v_session;

PERFORM public.set_hostel_meal_phase(
        v_session,
        'closed'
    );

    IF (
SELECT updated_at
FROM public.hostel_meal_sessions
WHERE id = v_session
    ) IS DISTINCT FROM v_updated_at
    THEN

    RAISE EXCEPTION
    'FAIL: Repeated closure modified timestamp';

END IF;

    RAISE NOTICE
        'PASS: Repeated closure is idempotent';

END;
$$;


-- =====================================================
-- 3. STUDENT AUTHORIZATION
-- =====================================================

SELECT set_config(
               'request.jwt.claim.sub',
               'd0000000-0000-4000-8000-000000000002',
               TRUE
       );


DO $$
BEGIN

BEGIN

        PERFORM public.set_hostel_meal_phase(
            current_setting(
                'mealcheck.lifecycle_session'
            )::UUID,
            'open'
        );

        RAISE EXCEPTION
            'FAIL: Student modified meal phase';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Student phase modification blocked';

END;

END;
$$;


-- =====================================================
-- 4. ANONYMOUS AUTHORIZATION
-- =====================================================

RESET ROLE;

DO $$
BEGIN

    IF has_function_privilege(
        'anon',
        'public.set_hostel_meal_phase(uuid,text)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Anonymous phase modification exposed';

END IF;

    RAISE NOTICE
        'PASS: Anonymous phase modification blocked';

END;
$$;


ROLLBACK;

\echo 1..1
\echo ok 1 - meal lifecycle assertions completed