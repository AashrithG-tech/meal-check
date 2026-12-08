\set ON_ERROR_STOP on

BEGIN;

-- Create synthetic institutions and users.

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_other_institution UUID;
BEGIN

SELECT id INTO STRICT v_institution
FROM public.institutions
WHERE slug = 'sir-mvit';

SELECT id INTO STRICT v_hostel
FROM public.hostels
WHERE institution_id = v_institution
  AND code = 'DEMO-01';

INSERT INTO public.institutions (name, slug)
VALUES ('Management Test College', 'management-test')
    RETURNING id INTO v_other_institution;

INSERT INTO auth.users (
    id, aud, role, email, created_at, updated_at
)
VALUES
    (
        '20000000-0000-4000-8000-000000000001',
        'authenticated',
        'authenticated',
        'management-student@mealcheck.example',
        NOW(), NOW()
    ),
    (
        '20000000-0000-4000-8000-000000000002',
        'authenticated',
        'authenticated',
        'management-admin@mealcheck.example',
        NOW(), NOW()
    ),
    (
        '20000000-0000-4000-8000-000000000003',
        'authenticated',
        'authenticated',
        'management-foreign@mealcheck.example',
        NOW(), NOW()
    );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES
    (
        '20000000-0000-4000-8000-000000000001',
        'Management Student',
        'MGMT-001',
        'student',
        v_institution,
        v_hostel
    ),
    (
        '20000000-0000-4000-8000-000000000002',
        'Management Admin',
        NULL,
        'admin',
        v_institution,
        v_hostel
    ),
    (
        '20000000-0000-4000-8000-000000000003',
        'Foreign Student',
        'MGMT-002',
        'student',
        v_other_institution,
        NULL
    );

RAISE NOTICE 'PASS: Management fixtures created';

END;
$$;


-- Authenticate as administrator.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '20000000-0000-4000-8000-000000000002',
               TRUE
       );


DO $$
DECLARE
v_student UUID :=
        '20000000-0000-4000-8000-000000000001';

    v_foreign UUID :=
        '20000000-0000-4000-8000-000000000003';

    v_active_before BIGINT;
    v_inactive_before BIGINT;

BEGIN

    -- Test student listing.

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_managed_students()
        WHERE id = v_student
    ) THEN
        RAISE EXCEPTION 'FAIL: Student listing';
END IF;

    RAISE NOTICE 'PASS: Administrator student listing';

    -- Test cross-institution isolation.

    IF EXISTS (
        SELECT 1
        FROM public.get_managed_students()
        WHERE id = v_foreign
    ) THEN
        RAISE EXCEPTION 'FAIL: Foreign student exposed';
END IF;

    RAISE NOTICE 'PASS: Foreign student hidden';

    -- Test editing student details.

    PERFORM public.update_managed_student(
        v_student,
        'Updated Student',
        'MGMT-101',
        '305',
        'Block B'
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_managed_students()
        WHERE id = v_student
          AND name = 'Updated Student'
          AND student_id = 'MGMT-101'
          AND room = '305'
          AND block = 'Block B'
    ) THEN
        RAISE EXCEPTION 'FAIL: Student update';
END IF;

    RAISE NOTICE 'PASS: Student details updated';

    -- Record current population statistics.

SELECT active_students, inactive_students
INTO v_active_before, v_inactive_before
FROM public.get_student_statistics();

-- Test account deactivation.

PERFORM public.set_student_active(
        v_student, FALSE
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_managed_students()
        WHERE id = v_student
          AND is_active = FALSE
    ) THEN
        RAISE EXCEPTION 'FAIL: Student deactivation';
END IF;

    RAISE NOTICE 'PASS: Student deactivated';

    -- Test real population statistics.

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_student_statistics()
        WHERE active_students = v_active_before - 1
          AND inactive_students = v_inactive_before + 1
    ) THEN
        RAISE EXCEPTION 'FAIL: Student statistics';
END IF;

    RAISE NOTICE 'PASS: Real student statistics updated';

    -- Test account reactivation.

    PERFORM public.set_student_active(
        v_student, TRUE
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_managed_students()
        WHERE id = v_student
          AND is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'FAIL: Student reactivation';
END IF;

    RAISE NOTICE 'PASS: Student reactivated';

    -- Test unauthorized foreign student modification.

BEGIN

        PERFORM public.set_student_active(
            v_foreign, FALSE
        );

        RAISE EXCEPTION 'FAIL: Foreign modification allowed';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Foreign student modification blocked';
END;

END;
$$;


-- Authenticate as student.

SELECT set_config(
               'request.jwt.claim.sub',
               '20000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
BEGIN

BEGIN

        PERFORM public.get_managed_students();

        RAISE EXCEPTION 'FAIL: Student accessed management';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Student management access blocked';
END;

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 'SUCCESS: All student management tests passed.'
-- MealCheck TAP compatibility
\echo 1..1
\echo ok 1 - student_management SQL assertions completed
