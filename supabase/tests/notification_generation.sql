\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_session UUID;
    v_user UUID;
    v_index INTEGER;
    v_created INTEGER;
    v_now TIMESTAMPTZ := clock_timestamp();

    v_admin UUID :=
        'c0000000-0000-4000-8000-000000000001';

    v_student_one UUID :=
        'c0000000-0000-4000-8000-000000000002';

    v_student_two UUID :=
        'c0000000-0000-4000-8000-000000000003';

    v_student_three UUID :=
        'c0000000-0000-4000-8000-000000000004';

    v_student_four UUID :=
        'c0000000-0000-4000-8000-000000000005';

BEGIN

    -- =================================================
    -- 1. ISOLATED TEST FIXTURES
    -- =================================================

INSERT INTO public.institutions (
    name, slug, timezone
)
VALUES (
           'Notification Generation Test',
           'notification-generation-test',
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
           'Notification Generation Hostel',
           'NOTIFY-GEN-01',
           100
       )
    RETURNING id INTO v_hostel;

FOR v_index IN 1..5 LOOP

        v_user := (
            'c0000000-0000-4000-8000-' ||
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
           'notification-gen-' || v_index ||
           '@mealcheck.example',
           NOW(),
           NOW()
       );

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id,
    hostel_id
)
VALUES (
           v_user,
           'Generation Test User ' || v_index,

           CASE
               WHEN v_index = 1 THEN NULL
               ELSE 'GEN-' || v_index
               END,

           CASE
               WHEN v_index = 1 THEN 'admin'
               ELSE 'student'
               END,

           v_institution,
           v_hostel
       );

END LOOP;

    -- Create a session whose declaration cutoff
    -- is twenty minutes away.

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
           'dinner',
           (v_now AT TIME ZONE 'Asia/Kolkata')::DATE,
           v_now + INTERVAL '20 minutes',
           v_now + INTERVAL '1 hour',
           v_now + INTERVAL '2 hours',
           'open'
       )
    RETURNING id INTO v_session;

IF (
SELECT COUNT(*)
FROM public.hostel_meal_session_students
WHERE session_id = v_session
    ) IS DISTINCT FROM 4::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Notification test roster';

END IF;

    -- Student one is eating.
    -- Student two is skipping.
    -- Students three and four have not responded.

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status
)
VALUES
    (v_session, v_student_one, 'eating'),
    (v_session, v_student_two, 'skipping');

RAISE NOTICE
        'PASS: Notification generation fixtures created';


    -- =================================================
    -- 2. DECLARATION REMINDERS
    -- =================================================

    v_created :=
        public.generate_hostel_notifications(v_hostel);

    -- Two pending students and one admin alert.

    IF v_created IS DISTINCT FROM 3 THEN

        RAISE EXCEPTION
            'FAIL: Expected 3 notifications, got %',
            v_created;

END IF;

    IF (
SELECT COUNT(*)
FROM public.notifications
WHERE session_id = v_session
  AND notification_type = 'declaration_reminder'
  AND recipient_id IN (
                       v_student_three,
                       v_student_four
    )
    ) IS DISTINCT FROM 2::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Pending student reminders';

END IF;

    IF EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE session_id = v_session
          AND notification_type = 'declaration_reminder'
          AND recipient_id IN (
              v_student_one,
              v_student_two
          )
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Responded student received reminder';

END IF;

    RAISE NOTICE
        'PASS: Only pending students reminded';


    -- =================================================
    -- 3. ADMIN LOW-COVERAGE ALERT
    -- =================================================

    IF NOT EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE session_id = v_session
          AND recipient_id = v_admin
          AND notification_type = 'low_response_coverage'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Low coverage alert missing';

END IF;

    RAISE NOTICE
        'PASS: Administrator low coverage alert';


    -- =================================================
    -- 4. DUPLICATE PROTECTION
    -- =================================================

    v_created :=
        public.generate_hostel_notifications(v_hostel);

    IF v_created IS DISTINCT FROM 0 THEN

        RAISE EXCEPTION
            'FAIL: Duplicate reminders generated';

END IF;

    RAISE NOTICE
        'PASS: Repeated generation does not duplicate alerts';


    -- =================================================
    -- 5. SIMULATE ACTIVE MEAL SERVICE
    -- =================================================

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff =
        v_now - INTERVAL '1 hour',

    service_start =
    v_now - INTERVAL '10 minutes',

    service_end =
    v_now + INTERVAL '1 hour',

    manual_phase = 'open'

WHERE id = v_session;

v_created :=
        public.generate_hostel_notifications(v_hostel);

    IF v_created IS DISTINCT FROM 1 THEN

        RAISE EXCEPTION
            'FAIL: Expected one attendance reminder, got %',
            v_created;

END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE session_id = v_session
          AND recipient_id = v_student_one
          AND notification_type = 'attendance_reminder'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Attendance reminder missing';

END IF;

    RAISE NOTICE
        'PASS: Confirmed student receives attendance reminder';


    -- =================================================
    -- 6. SIMULATE ATTENDANCE
    -- =================================================

UPDATE public.hostel_meal_responses
SET
    checked_in = TRUE,
    checked_in_at = v_now

WHERE session_id = v_session
  AND student_id = v_student_one;

v_created :=
        public.generate_hostel_notifications(v_hostel);

    IF v_created IS DISTINCT FROM 0 THEN

        RAISE EXCEPTION
            'FAIL: Unexpected notification during service';

END IF;

    RAISE NOTICE
        'PASS: Feedback is not requested prematurely';


    -- =================================================
    -- 7. SIMULATE COMPLETED MEAL SERVICE
    -- =================================================

UPDATE public.hostel_meal_sessions
SET
    declaration_cutoff =
        v_now - INTERVAL '3 hours',

    service_start =
    v_now - INTERVAL '2 hours',

    service_end =
    v_now - INTERVAL '10 minutes',

    manual_phase = 'closed'

WHERE id = v_session;

v_created :=
        public.generate_hostel_notifications(v_hostel);

    -- One student feedback reminder,
    -- one administrator waste reminder.

    IF v_created IS DISTINCT FROM 2 THEN

        RAISE EXCEPTION
            'FAIL: Expected 2 completed meal notifications, got %',
            v_created;

END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE session_id = v_session
          AND recipient_id = v_student_one
          AND notification_type = 'feedback_reminder'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Feedback reminder missing';

END IF;

    RAISE NOTICE
        'PASS: Attended student receives feedback reminder';

    IF NOT EXISTS (
        SELECT 1
        FROM public.notifications
        WHERE session_id = v_session
          AND recipient_id = v_admin
          AND notification_type = 'waste_record_reminder'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Waste record reminder missing';

END IF;

    RAISE NOTICE
        'PASS: Administrator receives waste record reminder';


    -- =================================================
    -- 8. COMPLETED MEAL DEDUPLICATION
    -- =================================================

    IF public.generate_hostel_notifications(v_hostel)
        IS DISTINCT FROM 0
    THEN

        RAISE EXCEPTION
            'FAIL: Completed meal notifications duplicated';

END IF;

    RAISE NOTICE
        'PASS: Completed meal notifications deduplicated';


    -- =================================================
    -- 9. CLIENT EXECUTION SECURITY
    -- =================================================

    IF has_function_privilege(
        'authenticated',
        'public.generate_hostel_notifications(uuid)',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.generate_hostel_notifications(uuid)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Notification generator exposed to clients';

END IF;

    RAISE NOTICE
        'PASS: Notification generator restricted to trusted roles';


    -- =================================================
    -- 10. INACTIVE HOSTEL VALIDATION
    -- =================================================

UPDATE public.hostels
SET is_active = FALSE
WHERE id = v_hostel;

BEGIN

        PERFORM public.generate_hostel_notifications(
            v_hostel
        );

        RAISE EXCEPTION
            'FAIL: Inactive hostel notification generation';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Inactive hostel rejected';

END;

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - automatic notification generation assertions completed