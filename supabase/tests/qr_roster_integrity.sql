\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;

    v_valid_session UUID;
    v_late_session UUID;

    v_admin UUID :=
        'f0000000-0000-4000-8000-000000000001';

    v_now TIMESTAMPTZ := clock_timestamp();

BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'QR Roster Integrity Test',
           'qr-roster-integrity-test',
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
           'QR Integrity Hostel',
           'QR-INTEGRITY-01',
           100
       )
    RETURNING id INTO v_hostel;


INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_admin,
           'authenticated',
           'authenticated',
           'qr-integrity-admin@mealcheck.example',
           NOW(), NOW()
       );


INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES (
           v_admin,
           'QR Integrity Administrator',
           NULL,
           'admin',
           v_institution,
           v_hostel
       );


-- Create a valid session before its cutoff.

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
           v_now + INTERVAL '60 minutes',
           v_now + INTERVAL '120 minutes'
       )
    RETURNING id INTO v_valid_session;


-- Simulate progression into active meal service.

UPDATE public.hostel_meal_sessions

SET
    roster_captured_at =
        v_now - INTERVAL '4 hours',

    declaration_cutoff =
    v_now - INTERVAL '2 hours',

    service_start =
    v_now - INTERVAL '30 minutes',

    service_end =
    v_now + INTERVAL '60 minutes'

WHERE id = v_valid_session;


-- Create a session after its declaration cutoff.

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
           v_now - INTERVAL '30 minutes',
           v_now + INTERVAL '60 minutes'
       )
    RETURNING id INTO v_late_session;


PERFORM set_config(
        'mealcheck.qr_valid_session',
        v_valid_session::TEXT,
        TRUE
    );

    PERFORM set_config(
        'mealcheck.qr_late_session',
        v_late_session::TEXT,
        TRUE
    );

    RAISE NOTICE
        'PASS: QR roster integrity fixtures created';

END;
$$;


SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               'f0000000-0000-4000-8000-000000000001',
               TRUE
       );


DO $$
DECLARE
v_valid UUID :=
        current_setting(
            'mealcheck.qr_valid_session'
        )::UUID;

    v_late UUID :=
        current_setting(
            'mealcheck.qr_late_session'
        )::UUID;

    v_result JSONB;

BEGIN

    -- A valid captured roster can issue a QR token.

    v_result :=
        public.generate_attendance_token(v_valid);

    IF v_result->>'token' IS NULL THEN

        RAISE EXCEPTION
            'FAIL: Valid roster QR generation';

END IF;

    RAISE NOTICE
        'PASS: Valid roster permits QR generation';


    -- A late session must not issue a QR token.

BEGIN

        PERFORM public.generate_attendance_token(
            v_late
        );

        RAISE EXCEPTION
            'FAIL: Late session generated QR token';

EXCEPTION
        WHEN SQLSTATE '55000' THEN

            RAISE NOTICE
                'PASS: Late roster QR generation blocked';

END;

END;
$$;


RESET ROLE;


DO $$
BEGIN

    IF EXISTS (

        SELECT 1

        FROM public.hostel_attendance_tokens

        WHERE session_id = current_setting(
            'mealcheck.qr_late_session'
        )::UUID

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Late session token persisted';

END IF;

    RAISE NOTICE
        'PASS: No invalid QR token persisted';


    IF has_function_privilege(
        'authenticated',
        'public.validate_attendance_token_roster()',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.validate_attendance_token_roster()',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Internal QR validation exposed';

END IF;

    RAISE NOTICE
        'PASS: Internal QR validation protected';

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - QR roster integrity assertions completed