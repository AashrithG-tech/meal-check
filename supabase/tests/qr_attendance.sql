\set ON_ERROR_STOP on

BEGIN;

-- 1. Create isolated QR attendance fixtures.

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_other_institution UUID;
    v_other_hostel UUID;
    v_session UUID;
    v_user UUID;
    n INTEGER;
BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'QR Test Institution',
           'qr-regression',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_institution,
           'QR Test Hostel',
           'QR-01'
       )
    RETURNING id INTO v_hostel;

INSERT INTO public.institutions (
    name, slug
)
VALUES (
           'Foreign QR Institution',
           'qr-foreign-regression'
       )
    RETURNING id INTO v_other_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_other_institution,
           'Foreign QR Hostel',
           'QR-02'
       )
    RETURNING id INTO v_other_hostel;

FOR n IN 1..6 LOOP

        v_user := (
            '90000000-0000-4000-8000-' ||
            lpad(n::TEXT, 12, '0')
        )::UUID;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_user,
           'authenticated',
           'authenticated',
           'qr-test-' || n || '@mealcheck.example',
           NOW(), NOW()
       );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES (
           v_user,
           'QR Test User ' || n,

           CASE
               WHEN n = 1 THEN NULL
               ELSE 'QR-' || n
               END,

           CASE
               WHEN n = 1 THEN 'admin'
               ELSE 'student'
               END,

           CASE
               WHEN n = 5 THEN v_other_institution
               ELSE v_institution
               END,

           CASE
               WHEN n = 5 THEN v_other_hostel
               ELSE v_hostel
               END
       );

END LOOP;

    -- Create an isolated active meal session.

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
           clock_timestamp() + INTERVAL '30 minutes',
           clock_timestamp() + INTERVAL '60 minutes',
           clock_timestamp() + INTERVAL '120 minutes'
       )
    RETURNING id INTO v_session;

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status
)
VALUES
    (
        v_session,
        '90000000-0000-4000-8000-000000000002',
        'eating'
    ),
    (
        v_session,
        '90000000-0000-4000-8000-000000000003',
        'skipping'
    ),
    (
        v_session,
        '90000000-0000-4000-8000-000000000004',
        'eating'
    ),
    (
        v_session,
        '90000000-0000-4000-8000-000000000006',
        'eating'
    );


    -- Simulate the progression into active meal service
    -- after capturing the roster and recording declarations.

    UPDATE public.hostel_meal_sessions
    SET
        roster_captured_at = NOW() - INTERVAL '4 hours',
        declaration_cutoff = NOW() - INTERVAL '60 minutes',
        service_start = NOW() - INTERVAL '30 minutes',
        service_end = NOW() + INTERVAL '60 minutes'
    WHERE id = v_session;

PERFORM set_config(
        'mealcheck.qr_session',
        v_session::TEXT,
        TRUE
    );

    RAISE NOTICE 'PASS: Isolated QR fixtures created';

END;
$$;


-- 2. Authenticate as administrator and generate QR.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '90000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
DECLARE
v_session UUID :=
        current_setting('mealcheck.qr_session')::UUID;

    v_result JSONB;
    v_token TEXT;
    v_expiry TIMESTAMPTZ;
BEGIN

    v_result :=
        public.generate_attendance_token(v_session);

    v_token := v_result->>'token';

    v_expiry :=
        (v_result->>'expires_at')::TIMESTAMPTZ;

    IF v_token IS NULL
       OR v_token !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid generated token';
END IF;

    RAISE NOTICE 'PASS: Administrator QR generated';

    IF v_expiry IS NULL
       OR v_expiry <= clock_timestamp()
       OR v_expiry >
           clock_timestamp() + INTERVAL '30 seconds'
    THEN
        RAISE EXCEPTION 'Incorrect QR expiration';
END IF;

    RAISE NOTICE 'PASS: QR expiration verified';

    PERFORM set_config(
        'mealcheck.qr_token',
        v_token,
        TRUE
    );

END;
$$;


-- 3. Authenticate as an eligible student.

SELECT set_config(
               'request.jwt.claim.sub',
               '90000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
DECLARE
v_session UUID :=
        current_setting('mealcheck.qr_session')::UUID;

    v_token TEXT :=
        current_setting('mealcheck.qr_token');
BEGIN

    -- Students cannot generate QR codes.

BEGIN

        PERFORM public.generate_attendance_token(
            v_session
        );

        RAISE EXCEPTION 'Student generated QR';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Student QR generation blocked';
END;

    -- Reject fabricated QR tokens.

BEGIN

        PERFORM public.check_in_with_qr(
            v_session,
            repeat('a', 64)
        );

        RAISE EXCEPTION 'Fake token accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE
                'PASS: Fabricated QR token rejected';
END;

    -- Token storage must remain private.

BEGIN

        PERFORM 1
        FROM public.hostel_attendance_tokens;

        RAISE EXCEPTION 'Token storage exposed';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Direct token access blocked';
END;

    -- Accept valid QR attendance.

    PERFORM public.check_in_with_qr(
        v_session,
        v_token
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE session_id = v_session
          AND student_id = auth.uid()
          AND checked_in = TRUE
          AND checked_in_at IS NOT NULL
    )
    THEN
        RAISE EXCEPTION 'QR attendance not recorded';
END IF;

    RAISE NOTICE 'PASS: Valid QR attendance recorded';

    -- Duplicate attendance must fail.

BEGIN

        PERFORM public.check_in_with_qr(
            v_session,
            v_token
        );

EXCEPTION
        WHEN OTHERS THEN
            RAISE NOTICE
                'PASS: Duplicate QR attendance blocked';
            RETURN;
END;

    RAISE EXCEPTION 'Duplicate attendance accepted';

END;
$$;


-- 4. A student who declared skipping cannot check in.

SELECT set_config(
               'request.jwt.claim.sub',
               '90000000-0000-4000-8000-000000000003',
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.check_in_with_qr(
            current_setting('mealcheck.qr_session')::UUID,
            current_setting('mealcheck.qr_token')
        );

EXCEPTION
        WHEN OTHERS THEN
            RAISE NOTICE
                'PASS: Skipping student attendance blocked';
            RETURN;
END;

    RAISE EXCEPTION 'Skipping student checked in';

END;
$$;


-- 5. Another eligible student can use the same live QR.

SELECT set_config(
               'request.jwt.claim.sub',
               '90000000-0000-4000-8000-000000000004',
               TRUE
       );

DO $$
BEGIN

    PERFORM public.check_in_with_qr(
        current_setting('mealcheck.qr_session')::UUID,
        current_setting('mealcheck.qr_token')
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses
        WHERE session_id =
            current_setting('mealcheck.qr_session')::UUID
          AND student_id = auth.uid()
          AND checked_in = TRUE
    )
    THEN
        RAISE EXCEPTION 'Second student check-in failed';
END IF;

    RAISE NOTICE
        'PASS: Shared live QR supports multiple students';

END;
$$;


-- 6. Cross-institution attendance must fail.

SELECT set_config(
               'request.jwt.claim.sub',
               '90000000-0000-4000-8000-000000000005',
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.check_in_with_qr(
            current_setting('mealcheck.qr_session')::UUID,
            current_setting('mealcheck.qr_token')
        );

        RAISE EXCEPTION
            'Cross-institution QR attendance allowed';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Cross-institution QR blocked';
END;

END;
$$;


-- 7. Expire the isolated test token.
-- No waiting or system clock changes required.

RESET ROLE;

UPDATE public.hostel_attendance_tokens
SET
    created_at = NOW() - INTERVAL '2 minutes',
    expires_at = NOW() - INTERVAL '1 minute'
WHERE session_id =
    current_setting('mealcheck.qr_session')::UUID;


-- 8. Authenticate as an eligible student
-- who has not previously checked in.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '90000000-0000-4000-8000-000000000006',
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.check_in_with_qr(
            current_setting('mealcheck.qr_session')::UUID,
            current_setting('mealcheck.qr_token')
        );

        RAISE EXCEPTION 'Expired token accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE
                'PASS: Expired QR token rejected';
END;

END;
$$;


RESET ROLE;

-- 9. Verify final attendance count.

DO $$
DECLARE
v_count INTEGER;
BEGIN

SELECT count(*)
INTO v_count
FROM public.hostel_meal_responses
WHERE session_id =
      current_setting('mealcheck.qr_session')::UUID
      AND checked_in = TRUE;

IF v_count <> 2 THEN
        RAISE EXCEPTION
            'Incorrect QR attendance count: %',
            v_count;
END IF;

    RAISE NOTICE
        'PASS: Final attendance count verified';

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - QR attendance SQL assertions completed