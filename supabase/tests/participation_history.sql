\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_other_institution UUID;
    v_hostel UUID;

    v_admin UUID := gen_random_uuid();
    v_foreign_admin UUID := gen_random_uuid();
    v_student1 UUID := gen_random_uuid();
    v_student2 UUID := gen_random_uuid();

    v_breakfast UUID;
    v_lunch UUID;

    v_now TIMESTAMPTZ := clock_timestamp();

    v_today DATE :=
        (v_now AT TIME ZONE 'Asia/Kolkata')::DATE;

BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Participation Test Institution',
           'participation-test',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Foreign Participation Institution',
           'foreign-participation-test',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_other_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_institution,
           'Participation Test Hostel',
           'PARTICIPATION-01'
       )
    RETURNING id INTO v_hostel;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES
    (
        v_admin, 'authenticated', 'authenticated',
        'participation-admin@mealcheck.example',
        NOW(), NOW()
    ),
    (
        v_foreign_admin, 'authenticated', 'authenticated',
        'participation-foreign@mealcheck.example',
        NOW(), NOW()
    ),
    (
        v_student1, 'authenticated', 'authenticated',
        'participation-student1@mealcheck.example',
        NOW(), NOW()
    ),
    (
        v_student2, 'authenticated', 'authenticated',
        'participation-student2@mealcheck.example',
        NOW(), NOW()
    );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES
    (
        v_admin, 'Test Admin', NULL,
        'admin', v_institution, NULL
    ),
    (
        v_foreign_admin, 'Foreign Admin', NULL,
        'admin', v_other_institution, NULL
    ),
    (
        v_student1, 'Student One', 'PART-001',
        'student', v_institution, v_hostel
    ),
    (
        v_student2, 'Student Two', 'PART-002',
        'student', v_institution, v_hostel
    );

-- Create sessions before cutoff so rosters
-- are captured legitimately.

INSERT INTO public.hostel_meal_sessions (
    hostel_id, meal_id, meal_date,
    declaration_cutoff, service_start, service_end
)
VALUES (
           v_hostel, 'breakfast', v_today - 1,
           v_now + INTERVAL '1 hour',
           v_now + INTERVAL '2 hours',
           v_now + INTERVAL '3 hours'
       )
    RETURNING id INTO v_breakfast;

INSERT INTO public.hostel_meal_sessions (
    hostel_id, meal_id, meal_date,
    declaration_cutoff, service_start, service_end
)
VALUES (
           v_hostel, 'lunch', v_today - 1,
           v_now + INTERVAL '4 hours',
           v_now + INTERVAL '5 hours',
           v_now + INTERVAL '6 hours'
       )
    RETURNING id INTO v_lunch;

-- Breakfast: one attended, one skipped.
-- Lunch: one confirmed no-show, one pending.

INSERT INTO public.hostel_meal_responses (
    session_id, student_id, status,
    checked_in, checked_in_at
)
VALUES
    (
        v_breakfast, v_student1,
        'eating', TRUE, v_now - INTERVAL '1 day'
    ),
    (
        v_breakfast, v_student2,
        'skipping', FALSE, NULL
    ),
    (
        v_lunch, v_student1,
        'eating', FALSE, NULL
    );

-- Simulate completed historical sessions.

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff = v_now - INTERVAL '26 hours',
    service_start = v_now - INTERVAL '25 hours',
    service_end = v_now - INTERVAL '23 hours',
    roster_captured_at = v_now - INTERVAL '27 hours'
WHERE id IN (v_breakfast, v_lunch);

-- A historical session created too late
-- to have a trustworthy roster.

INSERT INTO public.hostel_meal_sessions (
    hostel_id, meal_id, meal_date,
    declaration_cutoff, service_start, service_end
)
VALUES (
           v_hostel, 'dinner', v_today - 2,
           v_now - INTERVAL '50 hours',
           v_now - INTERVAL '49 hours',
           v_now - INTERVAL '48 hours'
       );

-- An upcoming meal must not appear in
-- completed historical participation reports.

INSERT INTO public.hostel_meal_sessions (
    hostel_id, meal_id, meal_date,
    declaration_cutoff, service_start, service_end
)
VALUES (
           v_hostel, 'dinner', v_today,
           v_now + INTERVAL '1 hour',
           v_now + INTERVAL '2 hours',
           v_now + INTERVAL '3 hours'
       );

PERFORM set_config(
        'mealcheck.test_hostel',
        v_hostel::TEXT, TRUE
    );

    PERFORM set_config(
        'mealcheck.test_admin',
        v_admin::TEXT, TRUE
    );

    PERFORM set_config(
        'mealcheck.test_foreign_admin',
        v_foreign_admin::TEXT, TRUE
    );

    PERFORM set_config(
        'mealcheck.test_student',
        v_student1::TEXT, TRUE
    );

    RAISE NOTICE 'PASS: Historical fixtures created';

END;
$$;


SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               current_setting('mealcheck.test_admin'),
               TRUE
       );


DO $$
DECLARE
v_hostel UUID :=
        current_setting('mealcheck.test_hostel')::UUID;

    v_row RECORD;

BEGIN

SELECT *
INTO STRICT v_row
FROM public.get_hostel_participation_history(
    v_hostel, 7
    )
WHERE verified_sessions = 2;

IF v_row.completed_sessions IS DISTINCT FROM 2
       OR v_row.roster_total IS DISTINCT FROM 4
       OR v_row.confirmed IS DISTINCT FROM 2
       OR v_row.skipping IS DISTINCT FROM 1
       OR v_row.pending IS DISTINCT FROM 1
       OR v_row.checked_in IS DISTINCT FROM 1
       OR v_row.no_shows IS DISTINCT FROM 1
    THEN
        RAISE EXCEPTION 'FAIL: Participation totals';
END IF;

    RAISE NOTICE 'PASS: Historical participation totals';

    IF v_row.declaration_coverage IS DISTINCT FROM 75.00
       OR v_row.attendance_rate IS DISTINCT FROM 50.00
    THEN
        RAISE EXCEPTION 'FAIL: Historical rate calculation';
END IF;

    RAISE NOTICE 'PASS: Declaration coverage is 75%%';
    RAISE NOTICE 'PASS: Recorded attendance rate is 50%%';

SELECT *
INTO STRICT v_row
FROM public.get_hostel_participation_history(
    v_hostel, 7
    )
WHERE unavailable_sessions = 1;

IF v_row.verified_sessions IS DISTINCT FROM 0
       OR v_row.roster_total IS NOT NULL
       OR v_row.confirmed IS NOT NULL
       OR v_row.checked_in IS NOT NULL
       OR v_row.declaration_coverage IS NOT NULL
       OR v_row.attendance_rate IS NOT NULL
    THEN
        RAISE EXCEPTION 'FAIL: Unavailable historical roster';
END IF;

    RAISE NOTICE 'PASS: Unknown historical data remains unknown';

    IF EXISTS (
        SELECT 1
        FROM public.get_hostel_participation_history(
            v_hostel, 1
        )
    ) THEN
        RAISE EXCEPTION 'FAIL: Upcoming session included';
END IF;

    RAISE NOTICE 'PASS: Reporting period and completed-session filtering';

BEGIN

        PERFORM public.get_hostel_participation_history(
            v_hostel, 91
        );

        RAISE EXCEPTION 'FAIL: Invalid reporting period accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE 'PASS: Invalid reporting period rejected';
END;

END;
$$;


-- Student authorization test.

SELECT set_config(
               'request.jwt.claim.sub',
               current_setting('mealcheck.test_student'),
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.get_hostel_participation_history(
            current_setting('mealcheck.test_hostel')::UUID,
            7
        );

        RAISE EXCEPTION 'FAIL: Student accessed admin report';

EXCEPTION
        WHEN SQLSTATE '42501' THEN
            RAISE NOTICE 'PASS: Student report access denied';
END;

END;
$$;


-- Cross-institution authorization test.

SELECT set_config(
               'request.jwt.claim.sub',
               current_setting('mealcheck.test_foreign_admin'),
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.get_hostel_participation_history(
            current_setting('mealcheck.test_hostel')::UUID,
            7
        );

        RAISE EXCEPTION 'FAIL: Cross-institution report access';

EXCEPTION
        WHEN SQLSTATE '42501' THEN
            RAISE NOTICE 'PASS: Cross-institution report access denied';
END;

END;
$$;

RESET ROLE;


DO $$
BEGIN

    IF has_function_privilege(
        'anon',
        'public.get_hostel_participation_history(uuid,integer)',
        'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'FAIL: Anonymous report access';
END IF;

    RAISE NOTICE 'PASS: Anonymous report access blocked';

END;
$$;


ROLLBACK;

\echo 1..1
\echo ok 1 - historical participation analytics assertions completed