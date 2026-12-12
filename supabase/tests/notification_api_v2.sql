\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;

    v_student UUID :=
        'c2000000-0000-4000-8000-000000000001';

    v_other_student UUID :=
        'c2000000-0000-4000-8000-000000000002';

BEGIN

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Notification API Test',
           'notification-api-v2-test',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;

INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_institution,
           'Notification API Hostel',
           'NOTIFICATION-V2'
       )
    RETURNING id INTO v_hostel;

INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES
    (
        v_student,
        'authenticated',
        'authenticated',
        'notification-v2-test@mealcheck.example',
        NOW(), NOW()
    ),
    (
        v_other_student,
        'authenticated',
        'authenticated',
        'notification-v2-other@mealcheck.example',
        NOW(), NOW()
    );

INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES
    (
        v_student,
        'Notification Test Student',
        'NOTIFICATION-V2-001',
        'student',
        v_institution,
        v_hostel
    ),
    (
        v_other_student,
        'Other Notification Student',
        'NOTIFICATION-V2-002',
        'student',
        v_institution,
        v_hostel
    );

INSERT INTO public.notifications (
    recipient_id,
    hostel_id,
    notification_type,
    title,
    message,
    priority,
    deduplication_key,
    read_at,
    resolved_at,
    resolution_reason
)
VALUES
    (
        v_student,
        v_hostel,
        'system',
        'Unread notification',
        'Test notification',
        'normal',
        'v2-test-unread',
        NULL,
        NULL,
        NULL
    ),
    (
        v_student,
        v_hostel,
        'system',
        'Read notification',
        'Test notification',
        'normal',
        'v2-test-read',
        NOW(),
        NULL,
        NULL
    ),
    (
        v_student,
        v_hostel,
        'system',
        'Resolved notification',
        'Test notification',
        'normal',
        'v2-test-resolved',
        NULL,
        NOW(),
        'action_completed'
    ),
    (
        v_other_student,
        v_hostel,
        'system',
        'Private notification',
        'Another student notification',
        'normal',
        'v2-test-private',
        NULL,
        NULL,
        NULL
    );

RAISE NOTICE
        'PASS: Notification API fixtures created';

END;
$$;

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               'c2000000-0000-4000-8000-000000000001',
               TRUE
       );

DO $$
BEGIN

    IF (
SELECT COUNT(*)
FROM public.get_my_notifications_v2(50, 'all')
    ) IS DISTINCT FROM 3::BIGINT THEN

    RAISE EXCEPTION 'FAIL: All filter';

END IF;

    RAISE NOTICE 'PASS: All notification filter';

    IF (
SELECT COUNT(*)
FROM public.get_my_notifications_v2(50, 'unread')
    ) IS DISTINCT FROM 1::BIGINT THEN

    RAISE EXCEPTION 'FAIL: Unread filter';

END IF;

    RAISE NOTICE 'PASS: Unread notification filter';

    IF (
SELECT COUNT(*)
FROM public.get_my_notifications_v2(50, 'resolved')
    ) IS DISTINCT FROM 1::BIGINT THEN

    RAISE EXCEPTION 'FAIL: Resolved filter';

END IF;

    RAISE NOTICE 'PASS: Resolved notification filter';

    IF NOT EXISTS (
        SELECT 1
        FROM public.get_my_notifications_v2(50, 'resolved')
        WHERE resolution_reason = 'action_completed'
          AND resolved_at IS NOT NULL
          AND read_at IS NULL
    ) THEN

        RAISE EXCEPTION
            'FAIL: Resolution metadata';

END IF;

    RAISE NOTICE
        'PASS: Read and resolved metadata remain independent';

    IF EXISTS (
        SELECT 1
        FROM public.get_my_notifications_v2(50, 'all')
        WHERE title = 'Private notification'
    ) THEN

        RAISE EXCEPTION
            'FAIL: Notification privacy';

END IF;

    RAISE NOTICE
        'PASS: Other student notifications protected';

    IF (
SELECT COUNT(*)
FROM public.get_my_notifications_v2(1, 'all')
    ) IS DISTINCT FROM 1::BIGINT THEN

    RAISE EXCEPTION 'FAIL: Notification limit';

END IF;

    RAISE NOTICE 'PASS: Notification limit respected';

BEGIN

        PERFORM public.get_my_notifications_v2(
            50, 'invalid'
        );

        RAISE EXCEPTION 'FAIL: Invalid filter accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE 'PASS: Invalid filter rejected';

END;

BEGIN

        PERFORM public.get_my_notifications_v2(
            101, 'all'
        );

        RAISE EXCEPTION 'FAIL: Invalid limit accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE 'PASS: Invalid limit rejected';

END;

END;
$$;

RESET ROLE;

DO $$
BEGIN

    IF has_function_privilege(
        'anon',
        'public.get_my_notifications_v2(integer,text)',
        'EXECUTE'
    ) THEN

        RAISE EXCEPTION
            'FAIL: Anonymous notification access';

END IF;

    RAISE NOTICE
        'PASS: Anonymous notification access blocked';

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - notification API v2 assertions completed