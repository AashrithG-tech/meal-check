\set ON_ERROR_STOP on

BEGIN;

-- Create isolated synthetic test fixtures.

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_foreign_institution UUID;
    v_foreign_hostel UUID;
    v_session UUID;
    v_future_session UUID;
    v_foreign_session UUID;
BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Waste Test Institution',
           'waste-regression',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_institution,
           'Waste Test Hostel',
           'WASTE-01'
       )
    RETURNING id INTO v_hostel;

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Foreign Waste Institution',
           'waste-foreign-regression',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_foreign_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_foreign_institution,
           'Foreign Waste Hostel',
           'WASTE-02'
       )
    RETURNING id INTO v_foreign_hostel;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES
    (
        'a0000000-0000-4000-8000-000000000001',
        'authenticated',
        'authenticated',
        'waste-admin@mealcheck.example',
        NOW(), NOW()
    ),
    (
        'a0000000-0000-4000-8000-000000000002',
        'authenticated',
        'authenticated',
        'waste-student@mealcheck.example',
        NOW(), NOW()
    );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES
    (
        'a0000000-0000-4000-8000-000000000001',
        'Waste Admin',
        NULL,
        'admin',
        v_institution,
        v_hostel
    ),
    (
        'a0000000-0000-4000-8000-000000000002',
        'Waste Student',
        'WASTE-STUDENT-01',
        'student',
        v_institution,
        v_hostel
    );

-- Completed meal.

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
           'lunch',
           (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
           NOW() - INTERVAL '3 hours',
           NOW() - INTERVAL '2 hours',
           NOW() - INTERVAL '1 hour',
           'closed'
       )
    RETURNING id INTO v_session;

-- Meal whose service has not started.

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
           NOW() + INTERVAL '1 hour',
           NOW() + INTERVAL '2 hours'
       )
    RETURNING id INTO v_future_session;

-- Completed meal in another institution.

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
           v_foreign_hostel,
           'lunch',
           (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE,
           NOW() - INTERVAL '3 hours',
           NOW() - INTERVAL '2 hours',
           NOW() - INTERVAL '1 hour',
           'closed'
       )
    RETURNING id INTO v_foreign_session;

PERFORM set_config(
        'mealcheck.waste_hostel',
        v_hostel::TEXT,
        TRUE
    );

    PERFORM set_config(
        'mealcheck.waste_session',
        v_session::TEXT,
        TRUE
    );

    PERFORM set_config(
        'mealcheck.waste_future_session',
        v_future_session::TEXT,
        TRUE
    );

    PERFORM set_config(
        'mealcheck.waste_foreign_session',
        v_foreign_session::TEXT,
        TRUE
    );

    PERFORM set_config(
        'mealcheck.waste_foreign_hostel',
        v_foreign_hostel::TEXT,
        TRUE
    );

    RAISE NOTICE 'PASS: Isolated waste fixtures created';

END;
$$;


-- Authenticate as administrator.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               'a0000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
DECLARE
v_session UUID :=
        current_setting('mealcheck.waste_session')::UUID;

    v_hostel UUID :=
        current_setting('mealcheck.waste_hostel')::UUID;
BEGIN

    -- Unrecorded meals must not be treated as zero waste.

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_hostel_waste_history(v_hostel, 30)
        WHERE session_id = v_session
          AND recorded = FALSE
          AND discarded_weight_kg IS NULL
    )
    THEN

        RAISE EXCEPTION
            'Unrecorded meal represented incorrectly';

END IF;

    RAISE NOTICE
        'PASS: Missing measurements preserved';

    -- Save actual waste measurements.

    PERFORM public.record_hostel_meal_waste(
        v_session,
        150,
        132,
        3.6,
        45,
        'Measured after meal service'
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_waste
        WHERE session_id = v_session
          AND prepared_portions = 150
          AND served_portions = 132
          AND discarded_weight_kg = 3.6
    )
    THEN

        RAISE EXCEPTION 'Waste record not saved';

END IF;

    RAISE NOTICE
        'PASS: Waste record saved';

    -- Verify computed financial and operational metrics.

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_hostel_waste_history(v_hostel, 30)
        WHERE session_id = v_session
          AND recorded = TRUE
          AND surplus_portions = 18
          AND estimated_surplus_cost = 810
          AND utilization_percent = 88
    )
    THEN

        RAISE EXCEPTION 'Incorrect waste calculations';

END IF;

    RAISE NOTICE
        'PASS: Waste analytics calculations';

    -- Reject impossible portion counts.

BEGIN

        PERFORM public.record_hostel_meal_waste(
            v_session, 100, 120, 2, 45
        );

        RAISE EXCEPTION
            'Invalid portion count accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Invalid portion count blocked';

END;

    -- Reject negative discarded weight.

BEGIN

        PERFORM public.record_hostel_meal_waste(
            v_session, 100, 90, -2, 45
        );

        RAISE EXCEPTION
            'Negative waste accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Negative waste blocked';

END;

    -- Reject recording before meal service.

BEGIN

        PERFORM public.record_hostel_meal_waste(
            current_setting(
                'mealcheck.waste_future_session'
            )::UUID,
            100, 90, 2, 45
        );

        RAISE EXCEPTION
            'Premature waste record accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Premature waste recording blocked';

END;

    -- Reject another institution's meal.

BEGIN

        PERFORM public.record_hostel_meal_waste(
            current_setting(
                'mealcheck.waste_foreign_session'
            )::UUID,
            100, 90, 2, 45
        );

        RAISE EXCEPTION
            'Cross-institution waste recording allowed';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Cross-institution write blocked';

END;

    -- Reject access to foreign hostel reporting.

BEGIN

        PERFORM public.get_hostel_waste_history(
            current_setting(
                'mealcheck.waste_foreign_hostel'
            )::UUID,
            30
        );

        RAISE EXCEPTION
            'Foreign waste history exposed';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Cross-institution history blocked';

END;

    -- Correct a record without creating duplicates.

    PERFORM public.record_hostel_meal_waste(
        v_session,
        150,
        135,
        3,
        NULL,
        'Corrected measurement'
    );

    IF (
SELECT count(*)
FROM public.hostel_meal_waste
WHERE session_id = v_session
    ) <> 1
    THEN

        RAISE EXCEPTION
            'Duplicate waste record created';

END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_hostel_waste_history(v_hostel, 30)
        WHERE session_id = v_session
          AND surplus_portions = 15
          AND utilization_percent = 90
          AND estimated_surplus_cost IS NULL
          AND discarded_weight_kg = 3
    )
    THEN

        RAISE EXCEPTION
            'Waste correction failed';

END IF;

    RAISE NOTICE
        'PASS: Record corrected without duplication';

    RAISE NOTICE
        'PASS: Unknown preparation costs preserved';

END;
$$;


-- Authenticate as student.

SELECT set_config(
               'request.jwt.claim.sub',
               'a0000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.hostel_meal_waste
        WHERE session_id =
            current_setting(
                'mealcheck.waste_session'
            )::UUID
    )
    THEN

        RAISE EXCEPTION
            'Student can view waste records';

END IF;

    RAISE NOTICE
        'PASS: Student waste records hidden';

BEGIN

        PERFORM public.record_hostel_meal_waste(
            current_setting(
                'mealcheck.waste_session'
            )::UUID,
            100, 90, 2, 45
        );

        RAISE EXCEPTION
            'Student waste modification allowed';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Student waste modification blocked';

END;

BEGIN

        PERFORM public.get_hostel_waste_history(
            current_setting(
                'mealcheck.waste_hostel'
            )::UUID,
            30
        );

        RAISE EXCEPTION
            'Student waste reporting allowed';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Student waste reporting blocked';

END;

END;
$$;


-- Confirm direct table writes remain prohibited.

DO $$
BEGIN

    IF has_table_privilege(
        'authenticated',
        'public.hostel_meal_waste',
        'INSERT'
    )
    OR has_table_privilege(
        'authenticated',
        'public.hostel_meal_waste',
        'UPDATE'
    )
    OR has_table_privilege(
        'authenticated',
        'public.hostel_meal_waste',
        'DELETE'
    )
    THEN

        RAISE EXCEPTION
            'Direct waste writes exposed';

END IF;

    RAISE NOTICE
        'PASS: Direct table writes blocked';

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 1..1
\echo ok 1 - meal waste SQL assertions completed