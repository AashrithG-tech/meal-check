\set ON_ERROR_STOP on

BEGIN;


-- Create isolated onboarding fixtures.

DO $$
DECLARE

v_institution UUID;
    v_foreign_institution UUID;
    v_hostel UUID;

BEGIN

INSERT INTO public.institutions (
    name, slug
)
VALUES (
           'Onboarding Test Institution',
           'onboarding-test'
       )
    RETURNING id INTO v_institution;


INSERT INTO public.institutions (
    name, slug
)
VALUES (
           'Foreign Onboarding Institution',
           'onboarding-foreign'
       )
    RETURNING id INTO v_foreign_institution;


INSERT INTO public.hostels (
    institution_id,
    name,
    code,
    capacity
)
VALUES (
           v_institution,
           'Onboarding Hostel',
           'ONBOARD-01',
           100
       )
    RETURNING id INTO v_hostel;


INSERT INTO public.hostels (
    institution_id,
    name,
    code,
    capacity
)
VALUES (
           v_foreign_institution,
           'Foreign Hostel',
           'ONBOARD-FOREIGN',
           100
       );


INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES
    (
        '70000000-0000-4000-8000-000000000001',
        'authenticated',
        'authenticated',
        'onboarding-admin@mealcheck.example',
        NOW(), NOW()
    ),
    (
        '70000000-0000-4000-8000-000000000002',
        'authenticated',
        'authenticated',
        'onboarding-student@mealcheck.example',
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
        '70000000-0000-4000-8000-000000000001',
        'Onboarding Administrator',
        NULL,
        'admin',
        v_institution,
        v_hostel
    ),
    (
        '70000000-0000-4000-8000-000000000002',
        'Existing Student',
        'ON001',
        'student',
        v_institution,
        v_hostel
    );


RAISE NOTICE
        'PASS: Onboarding fixtures created';

END;
$$;


-- Authenticate as administrator.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '70000000-0000-4000-8000-000000000001',
               TRUE
       );


-- Test valid registration and normalization.

DO $$
DECLARE
v_result JSONB;
BEGIN

    v_result := public.validate_student_onboarding(
        '  New Student  ',
        '  on002  ',
        '  NEW@EXAMPLE.COM  ',
        public.current_hostel_id(),
        ' 204 ',
        ' A '
    );

    IF v_result->>'valid' IS DISTINCT FROM 'true'
    THEN
        RAISE EXCEPTION
            'FAIL: Valid registration rejected: %',
            v_result;
END IF;

    RAISE NOTICE
        'PASS: Valid registration accepted';


    IF v_result->'normalized'->>'name'
            IS DISTINCT FROM 'New Student'

       OR v_result->'normalized'->>'registration_number'
            IS DISTINCT FROM 'ON002'

       OR v_result->'normalized'->>'email'
            IS DISTINCT FROM 'new@example.com'

       OR v_result->'normalized'->>'room'
            IS DISTINCT FROM '204'

       OR v_result->'normalized'->>'block'
            IS DISTINCT FROM 'A'

    THEN

        RAISE EXCEPTION
            'FAIL: Input normalization';

END IF;

    RAISE NOTICE
        'PASS: Student input normalized';

END;
$$;


-- Test invalid registration data.

DO $$
DECLARE
v_result JSONB;
BEGIN

    v_result := public.validate_student_onboarding(
        '',
        '',
        'invalid-email',
        NULL,
        repeat('X', 51),
        repeat('X', 101)
    );

    IF v_result->>'valid' IS DISTINCT FROM 'false'
    THEN
        RAISE EXCEPTION
            'FAIL: Invalid registration accepted';
END IF;

    IF jsonb_array_length(v_result->'errors') <> 6
    THEN
        RAISE EXCEPTION
            'FAIL: Missing validation errors: %',
            v_result;
END IF;

    RAISE NOTICE
        'PASS: Invalid registration blocked';

    RAISE NOTICE
        'PASS: Multiple validation errors returned';

END;
$$;


-- Test duplicate registration.

DO $$
DECLARE
v_result JSONB;
BEGIN

    v_result := public.validate_student_onboarding(
        'Duplicate Student',
        ' on001 ',
        'duplicate@example.com',
        public.current_hostel_id(),
        '205',
        'A'
    );

    IF v_result->>'valid' IS DISTINCT FROM 'false'
       OR NOT (
           v_result->'errors' @>
           '[{"code":"DUPLICATE_REGISTRATION"}]'::JSONB
       )
    THEN

        RAISE EXCEPTION
            'FAIL: Duplicate registration validation';

END IF;

    RAISE NOTICE
        'PASS: Duplicate registration detected';

END;
$$;


-- Obtain foreign hostel ID as database owner.

RESET ROLE;

SELECT set_config(
               'mealcheck.test_foreign_hostel',
               (
                   SELECT h.id::TEXT
                   FROM public.hostels h
                            JOIN public.institutions i
                                 ON i.id = h.institution_id
                   WHERE i.slug = 'onboarding-foreign'
                     AND h.code = 'ONBOARD-FOREIGN'
               ),
               TRUE
       );


-- Test cross-institution hostel assignment.

SET LOCAL ROLE authenticated;

DO $$
DECLARE
v_result JSONB;
BEGIN

    v_result := public.validate_student_onboarding(
        'Foreign Assignment',
        'ON003',
        'foreign@example.com',
        current_setting(
            'mealcheck.test_foreign_hostel'
        )::UUID
    );

    IF v_result->>'valid' IS DISTINCT FROM 'false'
       OR NOT (
           v_result->'errors' @>
           '[{"code":"INVALID_HOSTEL"}]'::JSONB
       )
    THEN

        RAISE EXCEPTION
            'FAIL: Foreign hostel assignment accepted';

END IF;

    RAISE NOTICE
        'PASS: Cross-institution hostel blocked';

END;
$$;


-- Authenticate as student.

SELECT set_config(
               'request.jwt.claim.sub',
               '70000000-0000-4000-8000-000000000002',
               TRUE
       );


-- Verify students cannot access onboarding.

DO $$
BEGIN

BEGIN

        PERFORM public.validate_student_onboarding(
            'Unauthorized Student',
            'ON004',
            'unauthorized@example.com',
            public.current_hostel_id()
        );

        RAISE EXCEPTION
            'FAIL: Student accessed onboarding';

EXCEPTION

        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Student onboarding access blocked';

END;

END;
$$;


RESET ROLE;

ROLLBACK;

\echo 'SUCCESS: All student onboarding validation tests passed.'
-- MealCheck TAP compatibility
\echo 1..1
\echo ok 1 - student_onboarding SQL assertions completed
