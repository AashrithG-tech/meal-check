\set ON_ERROR_STOP on

BEGIN;

-- Create isolated fixtures.

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Menu Test Institution',
           'menu-regression',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_institution,
           'Menu Test Hostel',
           'MENU-01'
       )
    RETURNING id INTO v_hostel;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES
    (
        '80000000-0000-4000-8000-000000000001',
        'authenticated',
        'authenticated',
        'menu-admin@mealcheck.example',
        NOW(), NOW()
    ),
    (
        '80000000-0000-4000-8000-000000000002',
        'authenticated',
        'authenticated',
        'menu-student@mealcheck.example',
        NOW(), NOW()
    );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES
    (
        '80000000-0000-4000-8000-000000000001',
        'Menu Admin',
        NULL,
        'admin',
        v_institution,
        v_hostel
    ),
    (
        '80000000-0000-4000-8000-000000000002',
        'Menu Student',
        'MENU-STUDENT-01',
        'student',
        v_institution,
        v_hostel
    );

PERFORM set_config(
        'mealcheck.test_hostel',
        v_hostel::TEXT,
        TRUE
    );

    RAISE NOTICE 'PASS: Isolated menu fixtures created';

END;
$$;

-- Authenticate as administrator.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '80000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
DECLARE
v_hostel UUID :=
        current_setting('mealcheck.test_hostel')::UUID;

    v_day INTEGER :=
        EXTRACT(
            ISODOW FROM
            (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE
        )::INTEGER;
BEGIN

    PERFORM public.upsert_hostel_meal_menu(
        v_hostel,
        v_day,
        'dinner',
        '  Paneer Dinner  ',
        ARRAY[' Roti ', 'Paneer', 'Rice']
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_menus
        WHERE hostel_id = v_hostel
          AND day_of_week = v_day
          AND meal_id = 'dinner'
          AND title = 'Paneer Dinner'
          AND items = ARRAY['Roti', 'Paneer', 'Rice']
    )
    THEN
        RAISE EXCEPTION 'Menu creation failed';
END IF;

    RAISE NOTICE 'PASS: Administrator menu saved';

    RAISE NOTICE 'PASS: Menu input normalized';

BEGIN

        PERFORM public.upsert_hostel_meal_menu(
            v_hostel,
            8,
            'dinner',
            'Invalid menu',
            ARRAY['Rice']
        );

        RAISE EXCEPTION 'Invalid weekday accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE 'PASS: Invalid weekday blocked';
END;

BEGIN

        PERFORM public.upsert_hostel_meal_menu(
            v_hostel,
            v_day,
            'dinner',
            'Invalid menu',
            ARRAY[]::TEXT[]
        );

        RAISE EXCEPTION 'Empty menu accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN
            RAISE NOTICE 'PASS: Empty menu blocked';
END;

END;
$$;

-- Generate a temporary meal session.

RESET ROLE;

DO $$
DECLARE
v_hostel UUID :=
        current_setting('mealcheck.test_hostel')::UUID;

    v_session UUID;
BEGIN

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
    RETURNING id INTO v_session;

IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_sessions
        WHERE id = v_session
          AND menu_title = 'Paneer Dinner'
          AND menu_items = ARRAY['Roti', 'Paneer', 'Rice']
          AND menu_captured_at IS NOT NULL
    )
    THEN
        RAISE EXCEPTION 'Menu snapshot failed';
END IF;

    RAISE NOTICE 'PASS: Daily menu snapshot captured';

END;
$$;

-- Update the recurring menu as administrator.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               '80000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
DECLARE
v_hostel UUID :=
        current_setting('mealcheck.test_hostel')::UUID;

    v_day INTEGER :=
        EXTRACT(
            ISODOW FROM
            (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE
        )::INTEGER;
BEGIN

    PERFORM public.upsert_hostel_meal_menu(
        v_hostel,
        v_day,
        'dinner',
        'Vegetable Dinner',
        ARRAY['Rice', 'Vegetable Curry']
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_menus
        WHERE hostel_id = v_hostel
          AND meal_id = 'dinner'
          AND day_of_week = v_day
          AND title = 'Vegetable Dinner'
    )
    THEN
        RAISE EXCEPTION 'Recurring menu update failed';
END IF;

    RAISE NOTICE 'PASS: Recurring menu updated';

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_sessions
        WHERE hostel_id = v_hostel
          AND meal_id = 'dinner'
          AND menu_title = 'Paneer Dinner'
    )
    THEN
        RAISE EXCEPTION 'Historical menu changed';
END IF;

    RAISE NOTICE 'PASS: Historical menu preserved';

END;
$$;

-- Authenticate as student.

SELECT set_config(
               'request.jwt.claim.sub',
               '80000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
DECLARE
v_hostel UUID :=
        current_setting('mealcheck.test_hostel')::UUID;
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_menus
        WHERE hostel_id = v_hostel
          AND title = 'Vegetable Dinner'
    )
    THEN
        RAISE EXCEPTION 'Student cannot read menu';
END IF;

    RAISE NOTICE 'PASS: Student menu retrieval';

BEGIN

        PERFORM public.upsert_hostel_meal_menu(
            v_hostel,
            1,
            'dinner',
            'Unauthorized change',
            ARRAY['Rice']
        );

        RAISE EXCEPTION 'Student menu modification allowed';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'PASS: Student menu modification blocked';
END;

BEGIN

UPDATE public.hostel_meal_menus
SET title = 'Unauthorized change'
WHERE hostel_id = v_hostel;

RAISE EXCEPTION 'Direct menu update allowed';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'PASS: Direct menu update blocked';
END;

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 1..1
\echo ok 1 - meal menu SQL assertions completed