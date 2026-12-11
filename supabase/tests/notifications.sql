\set ON_ERROR_STOP on

BEGIN;

-- =====================================================
-- 1. ISOLATED FIXTURES
-- =====================================================

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_user UUID;
    v_index INTEGER;
    v_notification UUID;
    v_duplicate UUID;
BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Notification Test Institution',
           'notification-regression',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code, capacity
)
VALUES (
           v_institution,
           'Notification Test Hostel',
           'NOTIFY-01',
           100
       )
    RETURNING id INTO v_hostel;

FOR v_index IN 1..3 LOOP

        v_user := (
            'b0000000-0000-4000-8000-' ||
            lpad(v_index::TEXT, 12, '0')
        )::UUID;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_user,
           'authenticated',
           'authenticated',
           'notification-' || v_index ||
           '@mealcheck.example',
           NOW(),
           NOW()
       );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES (
           v_user,
           'Notification User ' || v_index,
           CASE
               WHEN v_index = 1 THEN NULL
               ELSE 'NOTIFY-' || v_index
               END,
           CASE
               WHEN v_index = 1 THEN 'admin'
               ELSE 'student'
               END,
           v_institution,
           v_hostel
       );

END LOOP;

    PERFORM set_config(
        'mealcheck.notification_hostel',
        v_hostel::TEXT,
        TRUE
    );

    RAISE NOTICE
        'PASS: Notification fixtures created';


    -- Create a notification for student 1.

    v_notification := public.create_notification(
        'b0000000-0000-4000-8000-000000000002',
        v_hostel,
        NULL,
        'declaration_reminder',
        'Confirm your meal',
        'Please confirm your meal before the deadline.',
        'test-declaration-1',
        'high'
    );

    IF v_notification IS NULL THEN

        RAISE EXCEPTION
            'FAIL: Notification not created';

END IF;

    PERFORM set_config(
        'mealcheck.notification_one',
        v_notification::TEXT,
        TRUE
    );

    RAISE NOTICE
        'PASS: Notification created';


    -- Identical event must not generate duplicates.

    v_duplicate := public.create_notification(
        'b0000000-0000-4000-8000-000000000002',
        v_hostel,
        NULL,
        'declaration_reminder',
        'Confirm your meal',
        'Please confirm your meal before the deadline.',
        'test-declaration-1',
        'high'
    );

    IF v_duplicate IS NOT NULL THEN

        RAISE EXCEPTION
            'FAIL: Duplicate notification created';

END IF;

    RAISE NOTICE
        'PASS: Duplicate notification blocked';


    -- Another notification for the same student.

    PERFORM public.create_notification(
        'b0000000-0000-4000-8000-000000000002',
        v_hostel,
        NULL,
        'system',
        'Welcome to MealCheck',
        'Your student account is ready.',
        'test-welcome-1',
        'normal'
    );


    -- Same event key may be used for another student.

    v_notification := public.create_notification(
        'b0000000-0000-4000-8000-000000000003',
        v_hostel,
        NULL,
        'declaration_reminder',
        'Confirm your meal',
        'Please confirm your meal before the deadline.',
        'test-declaration-1',
        'high'
    );

    IF v_notification IS NULL THEN

        RAISE EXCEPTION
            'FAIL: Recipient-specific deduplication';

END IF;

    PERFORM set_config(
        'mealcheck.notification_other',
        v_notification::TEXT,
        TRUE
    );

    RAISE NOTICE
        'PASS: Recipient-specific deduplication';

END;
$$;


-- =====================================================
-- 2. AUTHENTICATE AS FIRST STUDENT
-- =====================================================

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               'b0000000-0000-4000-8000-000000000002',
               TRUE
       );

DO $$
DECLARE
v_notification UUID :=
        current_setting(
            'mealcheck.notification_one'
        )::UUID;

    v_other UUID :=
        current_setting(
            'mealcheck.notification_other'
        )::UUID;

    v_updated BIGINT;
    v_read_at TIMESTAMPTZ;
BEGIN

    IF (
SELECT COUNT(*)
FROM public.get_my_notifications(50, FALSE)
    ) IS DISTINCT FROM 2::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Personal notification retrieval';

END IF;

    RAISE NOTICE
        'PASS: Personal notifications retrieved';


    IF public.get_unread_notification_count()
        IS DISTINCT FROM 2::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Initial unread count';

END IF;

    RAISE NOTICE
        'PASS: Initial unread count';


    IF EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE id = v_other
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Other recipient notification visible';

END IF;

    RAISE NOTICE
        'PASS: Notification privacy enforced';


    IF public.mark_notification_read(v_other)
        IS DISTINCT FROM FALSE
    THEN

        RAISE EXCEPTION
            'FAIL: Foreign notification modified';

END IF;

    RAISE NOTICE
        'PASS: Foreign notification modification blocked';


    IF public.mark_notification_read(v_notification)
        IS DISTINCT FROM TRUE
    THEN

        RAISE EXCEPTION
            'FAIL: Mark notification read';

END IF;

    IF public.get_unread_notification_count()
        IS DISTINCT FROM 1::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Updated unread count';

END IF;

    RAISE NOTICE
        'PASS: Notification marked read';


    -- Repeating the operation must preserve read_at.

SELECT read_at
INTO STRICT v_read_at
FROM public.notifications
WHERE id = v_notification;

PERFORM public.mark_notification_read(
        v_notification
    );

    IF (
SELECT read_at
FROM public.notifications
WHERE id = v_notification
    ) IS DISTINCT FROM v_read_at
    OR v_read_at IS NULL
    THEN

    RAISE EXCEPTION
    'FAIL: Read timestamp not preserved';

END IF;

    RAISE NOTICE
        'PASS: Read operation is idempotent';


    IF (
SELECT COUNT(*)
FROM public.get_my_notifications(50, TRUE)
    ) IS DISTINCT FROM 1::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Unread notification filter';

END IF;

    RAISE NOTICE
        'PASS: Unread notification filtering';


    v_updated :=
        public.mark_all_notifications_read();

    IF v_updated IS DISTINCT FROM 1::BIGINT
       OR public.get_unread_notification_count()
            IS DISTINCT FROM 0::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Mark all notifications read';

END IF;

    RAISE NOTICE
        'PASS: All notifications marked read';


    -- Clients must not bypass the notification API.

    IF has_table_privilege(
        'authenticated',
        'public.notifications',
        'INSERT'
    )
    OR has_table_privilege(
        'authenticated',
        'public.notifications',
        'UPDATE'
    )
    OR has_table_privilege(
        'authenticated',
        'public.notifications',
        'DELETE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Direct notification writes exposed';

END IF;

    RAISE NOTICE
        'PASS: Direct notification writes blocked';


    IF has_function_privilege(
        'authenticated',
        'public.create_notification(uuid,uuid,uuid,text,text,text,text,text)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Internal notification generator exposed';

END IF;

    RAISE NOTICE
        'PASS: Internal notification generator protected';


BEGIN

        PERFORM public.get_my_notifications(101, FALSE);

        RAISE EXCEPTION
            'FAIL: Invalid notification limit accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Invalid notification limit rejected';

END;

END;
$$;


-- =====================================================
-- 3. VERIFY SECOND STUDENT IS UNAFFECTED
-- =====================================================

SELECT set_config(
               'request.jwt.claim.sub',
               'b0000000-0000-4000-8000-000000000003',
               TRUE
       );

DO $$
BEGIN

    IF public.get_unread_notification_count()
        IS DISTINCT FROM 1::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Other student notifications modified';

END IF;

    RAISE NOTICE
        'PASS: Other student notifications unaffected';

END;
$$;


-- =====================================================
-- 4. ADMINISTRATOR PRIVACY
-- =====================================================

SELECT set_config(
               'request.jwt.claim.sub',
               'b0000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.notifications
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Administrator can read personal notifications';

END IF;

    RAISE NOTICE
        'PASS: Administrator cannot read student notifications';

END;
$$;


-- =====================================================
-- 5. DEACTIVATED ACCOUNT ACCESS
-- =====================================================

SELECT public.set_student_active(
               'b0000000-0000-4000-8000-000000000003',
               FALSE
       );

SELECT set_config(
               'request.jwt.claim.sub',
               'b0000000-0000-4000-8000-000000000003',
               TRUE
       );

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.notifications
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Inactive student notification access';

END IF;

BEGIN

        PERFORM public.get_my_notifications(50, FALSE);

        RAISE EXCEPTION
            'FAIL: Inactive student notification RPC';

EXCEPTION
        WHEN insufficient_privilege THEN

            RAISE NOTICE
                'PASS: Inactive student notification access blocked';

END;

END;
$$;


-- =====================================================
-- 6. ANONYMOUS ACCESS
-- =====================================================

RESET ROLE;

DO $$
BEGIN

    IF has_function_privilege(
        'anon',
        'public.get_my_notifications(integer,boolean)',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.get_unread_notification_count()',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.mark_notification_read(uuid)',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.mark_all_notifications_read()',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Anonymous notification access exposed';

END IF;

    RAISE NOTICE
        'PASS: Anonymous notification API blocked';

END;
$$;


ROLLBACK;

\echo 1..1
\echo ok 1 - notification SQL assertions completed