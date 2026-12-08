\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE

v_institution_a UUID;
    v_institution_b UUID;

    v_user_a UUID :=
        '60000000-0000-4000-8000-000000000001';

    v_user_b UUID :=
        '60000000-0000-4000-8000-000000000002';

    v_user_c UUID :=
        '60000000-0000-4000-8000-000000000003';

BEGIN

    -- Create isolated institutions.

INSERT INTO public.institutions (
    name,
    slug
)
VALUES (
           'Registration Test A',
           'registration-test-a'
       )
    RETURNING id INTO v_institution_a;


INSERT INTO public.institutions (
    name,
    slug
)
VALUES (
           'Registration Test B',
           'registration-test-b'
       )
    RETURNING id INTO v_institution_b;


-- Create synthetic authentication users.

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
        v_user_a,
        'authenticated',
        'authenticated',
        'registration-a@mealcheck.example',
        NOW(),
        NOW()
    ),
    (
        v_user_b,
        'authenticated',
        'authenticated',
        'registration-b@mealcheck.example',
        NOW(),
        NOW()
    ),
    (
        v_user_c,
        'authenticated',
        'authenticated',
        'registration-c@mealcheck.example',
        NOW(),
        NOW()
    );


-- Register first student.

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id
)
VALUES (
           v_user_a,
           'Registration Student A',
           '  cs001  ',
           'student',
           v_institution_a
       );


IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_user_a
          AND student_id = 'CS001'
    ) THEN

        RAISE EXCEPTION
            'FAIL: Registration normalization';

END IF;

    RAISE NOTICE
        'PASS: Registration number normalized';


    -- Same registration in another institution.

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id
)
VALUES (
           v_user_b,
           'Registration Student B',
           'CS001',
           'student',
           v_institution_b
       );

RAISE NOTICE
        'PASS: Same registration across institutions allowed';


    -- Duplicate registration in the same institution.

BEGIN

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id
)
VALUES (
           v_user_c,
           'Registration Student C',
           'cs001',
           'student',
           v_institution_a
       );

RAISE EXCEPTION
            'FAIL: Duplicate registration accepted';

EXCEPTION
        WHEN unique_violation THEN

            RAISE NOTICE
                'PASS: Duplicate institution registration blocked';

END;


    -- Register with a different registration number.

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id
)
VALUES (
           v_user_c,
           'Registration Student C',
           'CS002',
           'student',
           v_institution_a
       );

RAISE NOTICE
        'PASS: Different registration accepted';


    -- Block duplicate registration during profile updates.

BEGIN

UPDATE public.profiles
SET student_id = ' cs001 '
WHERE id = v_user_c;

RAISE EXCEPTION
            'FAIL: Duplicate registration update accepted';

EXCEPTION
        WHEN unique_violation THEN

            RAISE NOTICE
                'PASS: Duplicate registration update blocked';

END;


    -- Verify failed update preserved the original value.

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_user_c
          AND student_id = 'CS002'
    ) THEN

        RAISE EXCEPTION
            'FAIL: Original registration not preserved';

END IF;

    RAISE NOTICE
        'PASS: Original registration preserved';

END;
$$;

ROLLBACK;

\echo 'SUCCESS: All student registration tests passed.'
-- MealCheck TAP compatibility
\echo 1..1
\echo ok 1 - student_registration SQL assertions completed
