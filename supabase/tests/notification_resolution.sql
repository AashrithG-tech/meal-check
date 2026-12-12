\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_session UUID;

    v_student UUID :=
        'b1000000-0000-4000-8000-000000000001';

    v_reminder UUID;
    v_system UUID;

    v_resolved INTEGER;
    v_resolved_at TIMESTAMPTZ;
    v_now TIMESTAMPTZ := clock_timestamp();

BEGIN

    -- 1. Create isolated test fixtures.

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Notification Resolution Test',
           'notification-resolution-test',
           'Asia/Kolkata'
       )
    RETURNING id INTO v_institution;


INSERT INTO public.hostels (
    institution_id, name, code
)
VALUES (
           v_institution,
           'Resolution Test Hostel',
           'RESOLUTION-01'
       )
    RETURNING id INTO v_hostel;


INSERT INTO auth.users (
    id, aud, role, email,
    created_at, updated_at
)
VALUES (
           v_student,
           'authenticated',
           'authenticated',
           'resolution-test@mealcheck.example',
           NOW(), NOW()
       );


INSERT INTO public.profiles (
    id, name, student_id, role,
    institution_id, hostel_id
)
VALUES (
           v_student,
           'Resolution Test Student',
           'RESOLUTION-001',
           'student',
           v_institution,
           v_hostel
       );


-- Create a session with a verified roster.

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
           v_now + INTERVAL '20 minutes',
           v_now + INTERVAL '60 minutes',
           v_now + INTERVAL '120 minutes'
       )
    RETURNING id INTO v_session;


-- 2. Create an actionable reminder.

INSERT INTO public.notifications (
    recipient_id,
    hostel_id,
    session_id,
    notification_type,
    title,
    message,
    priority,
    deduplication_key
)
VALUES (
           v_student,
           v_hostel,
           v_session,
           'declaration_reminder',
           'Confirm dinner',
           'Please confirm your meal.',
           'high',
           'resolution-test-declaration'
       )
    RETURNING id INTO v_reminder;


-- Create a general system notification.

INSERT INTO public.notifications (
    recipient_id,
    hostel_id,
    notification_type,
    title,
    message,
    priority,
    deduplication_key
)
VALUES (
           v_student,
           v_hostel,
           'system',
           'Welcome',
           'Welcome to MealCheck.',
           'normal',
           'resolution-test-system'
       )
    RETURNING id INTO v_system;


RAISE NOTICE
        'PASS: Notification resolution fixtures created';


    -- 3. Pending reminder remains unresolved.

    v_resolved :=
        public.resolve_hostel_notifications(v_hostel);

    IF v_resolved IS DISTINCT FROM 0 THEN

        RAISE EXCEPTION
            'FAIL: Active reminder resolved prematurely';

END IF;

    RAISE NOTICE
        'PASS: Active declaration reminder preserved';


    -- 4. Student completes the required action.

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status
)
VALUES (
           v_session,
           v_student,
           'eating'
       );


v_resolved :=
        public.resolve_hostel_notifications(v_hostel);

    IF v_resolved IS DISTINCT FROM 1 THEN

        RAISE EXCEPTION
            'FAIL: Completed action was not resolved';

END IF;


    IF NOT EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE id = v_reminder
          AND resolved_at IS NOT NULL
          AND resolution_reason = 'action_completed'
          AND read_at IS NULL
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Resolution metadata incorrect';

END IF;

    RAISE NOTICE
        'PASS: Completed declaration resolves reminder';

    RAISE NOTICE
        'PASS: Original read timestamp preserved';


    -- 5. Verify idempotency.

SELECT resolved_at
INTO STRICT v_resolved_at
FROM public.notifications
WHERE id = v_reminder;


v_resolved :=
        public.resolve_hostel_notifications(v_hostel);

    IF v_resolved IS DISTINCT FROM 0 THEN

        RAISE EXCEPTION
            'FAIL: Repeated resolution changed records';

END IF;


    IF (
SELECT resolved_at
FROM public.notifications
WHERE id = v_reminder
    ) IS DISTINCT FROM v_resolved_at
    THEN

    RAISE EXCEPTION
    'FAIL: Original resolution timestamp changed';

END IF;

    RAISE NOTICE
        'PASS: Notification resolution is idempotent';


    -- 6. General notifications remain unaffected.

    IF NOT EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE id = v_system
          AND resolved_at IS NULL
          AND resolution_reason IS NULL
    )
    THEN

        RAISE EXCEPTION
            'FAIL: General notification incorrectly resolved';

END IF;

    RAISE NOTICE
        'PASS: General notifications preserved';


    -- Save fixture identifiers for API testing.

    PERFORM set_config(
        'mealcheck.resolved_notification',
        v_reminder::TEXT,
        TRUE
    );

END;
$$;


-- 7. Authenticate as the fixture student.

SET LOCAL ROLE authenticated;

SELECT set_config(
               'request.jwt.claim.sub',
               'b1000000-0000-4000-8000-000000000001',
               TRUE
       );


DO $$
BEGIN

    IF public.get_unread_notification_count()
        IS DISTINCT FROM 1::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Incorrect unread notification count';

END IF;

    RAISE NOTICE
        'PASS: Resolved reminders excluded from unread count';


    IF (
SELECT COUNT(*)
FROM public.get_my_notifications(50, TRUE)
    ) IS DISTINCT FROM 1::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Unread filtering';

END IF;

    RAISE NOTICE
        'PASS: Resolved reminders excluded from unread list';


    IF (
SELECT COUNT(*)
FROM public.get_my_notifications(50, FALSE)
    ) IS DISTINCT FROM 2::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Notification history missing';

END IF;

    RAISE NOTICE
        'PASS: Resolved notification history retained';


    IF public.mark_all_notifications_read()
        IS DISTINCT FROM 1::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Mark-all-read affected resolved reminders';

END IF;

    RAISE NOTICE
        'PASS: Mark-all-read ignores resolved reminders';


    IF public.get_unread_notification_count()
        IS DISTINCT FROM 0::BIGINT
    THEN

        RAISE EXCEPTION
            'FAIL: Unread count not cleared';

END IF;

    RAISE NOTICE
        'PASS: Unread count clears correctly';

END;
$$;


RESET ROLE;


-- 8. Verify internal function security.

DO $$
BEGIN

    IF has_function_privilege(
        'authenticated',
        'public.resolve_hostel_notifications(uuid)',
        'EXECUTE'
    )

    OR has_function_privilege(
        'anon',
        'public.resolve_hostel_notifications(uuid)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Internal resolver exposed';

END IF;

    RAISE NOTICE
        'PASS: Internal notification resolver protected';


    IF EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE id = current_setting(
            'mealcheck.resolved_notification'
        )::UUID
          AND read_at IS NOT NULL
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Resolution overwrote actual read status';

END IF;

    RAISE NOTICE
        'PASS: Read and resolution states remain independent';

END;
$$;


ROLLBACK;

\echo 1..1
\echo ok 1 - notification resolution assertions completed