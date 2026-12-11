\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_institution UUID;
    v_hostel UUID;
    v_inactive_hostel UUID;
    v_today DATE;

    v_first_result JSONB;
    v_second_result JSONB;

    v_original_ids UUID[];
    v_current_ids UUID[];

    v_run_id UUID;

BEGIN

    -- =================================================
    -- 1. ISOLATED TEST FIXTURES
    -- =================================================

    v_today := (
        clock_timestamp()
        AT TIME ZONE 'Asia/Kolkata'
    )::DATE;

INSERT INTO public.institutions (
    name,
    slug,
    timezone
)
VALUES (
           'Maintenance Test Institution',
           'maintenance-regression',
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
           'Maintenance Test Hostel',
           'MAINTENANCE-01',
           100
       )
    RETURNING id INTO v_hostel;


INSERT INTO public.hostels (
    institution_id,
    name,
    code,
    capacity,
    is_active
)
VALUES (
           v_institution,
           'Inactive Maintenance Hostel',
           'MAINTENANCE-02',
           100,
           FALSE
       )
    RETURNING id INTO v_inactive_hostel;


INSERT INTO public.hostel_meal_schedules (
    hostel_id,
    meal_id,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES
    (
        v_hostel,
        'breakfast',
        '06:30',
        '07:30',
        '09:30'
    ),
    (
        v_hostel,
        'lunch',
        '11:30',
        '12:30',
        '14:30'
    ),
    (
        v_hostel,
        'dinner',
        '18:30',
        '19:30',
        '21:30'
    ),
    (
        v_inactive_hostel,
        'breakfast',
        '06:30',
        '07:30',
        '09:30'
    );


RAISE NOTICE
        'PASS: Maintenance fixtures created';


    -- =================================================
    -- 2. INITIAL MAINTENANCE EXECUTION
    -- =================================================

    v_first_result :=
        public.run_mealcheck_maintenance();


    IF v_first_result->>'status'
        IS DISTINCT FROM 'success'
    THEN

        RAISE EXCEPTION
            'FAIL: Maintenance execution: %',
            v_first_result;

END IF;


    RAISE NOTICE
        'PASS: Maintenance execution successful';


    IF (
SELECT COUNT(*)

FROM public.hostel_meal_sessions

WHERE hostel_id = v_hostel
  AND meal_date = v_today

    ) IS DISTINCT FROM 3::BIGINT
    THEN

    RAISE EXCEPTION
    'FAIL: Daily sessions not generated';

END IF;


    RAISE NOTICE
        'PASS: Daily sessions generated without frontend access';


    -- =================================================
    -- 3. INACTIVE HOSTELS
    -- =================================================

    IF EXISTS (

        SELECT 1

        FROM public.hostel_meal_sessions

        WHERE hostel_id = v_inactive_hostel

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Inactive hostel sessions generated';

END IF;


    RAISE NOTICE
        'PASS: Inactive hostels skipped';


    -- =================================================
    -- 4. SESSION SNAPSHOT PRESERVATION
    -- =================================================

SELECT array_agg(id ORDER BY id)

INTO v_original_ids

FROM public.hostel_meal_sessions

WHERE hostel_id = v_hostel
  AND meal_date = v_today;


-- Repeat the entire maintenance operation.

v_second_result :=
        public.run_mealcheck_maintenance();


    IF v_second_result->>'status'
        IS DISTINCT FROM 'success'
    THEN

        RAISE EXCEPTION
            'FAIL: Repeated maintenance execution';

END IF;


SELECT array_agg(id ORDER BY id)

INTO v_current_ids

FROM public.hostel_meal_sessions

WHERE hostel_id = v_hostel
  AND meal_date = v_today;


IF v_current_ids IS DISTINCT FROM v_original_ids
    THEN

        RAISE EXCEPTION
            'FAIL: Session identities changed';

END IF;


    RAISE NOTICE
        'PASS: Repeated execution preserves sessions';


    IF (
        v_second_result->>'sessions_created'
    )::INTEGER IS DISTINCT FROM 0
    THEN

        RAISE EXCEPTION
            'FAIL: Duplicate daily sessions generated';

END IF;


    RAISE NOTICE
        'PASS: Session generation is idempotent';


    IF (
        v_second_result->>'notifications_created'
    )::INTEGER IS DISTINCT FROM 0
    THEN

        RAISE EXCEPTION
            'FAIL: Duplicate maintenance notifications';

END IF;


    RAISE NOTICE
        'PASS: Maintenance notifications deduplicated';


    -- =================================================
    -- 5. EXECUTION HISTORY
    -- =================================================

    v_run_id :=
        (v_first_result->>'run_id')::UUID;


    IF NOT EXISTS (

        SELECT 1

        FROM public.maintenance_job_runs

        WHERE id = v_run_id

          AND status = 'success'

          AND completed_at IS NOT NULL

          AND completed_at >= started_at

          AND hostels_processed >= 1

          AND hostels_failed = 0

    )
    THEN

        RAISE EXCEPTION
            'FAIL: Maintenance execution history';

END IF;


    RAISE NOTICE
        'PASS: Maintenance execution history recorded';


    -- =================================================
    -- 6. PERMISSION ENFORCEMENT
    -- =================================================

    IF has_function_privilege(
        'authenticated',
        'public.run_mealcheck_maintenance()',
        'EXECUTE'
    )
    OR has_function_privilege(
        'anon',
        'public.run_mealcheck_maintenance()',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Maintenance exposed to clients';

END IF;


    RAISE NOTICE
        'PASS: Maintenance RPC protected';


    IF has_table_privilege(
        'authenticated',
        'public.maintenance_job_runs',
        'SELECT'
    )
    OR has_table_privilege(
        'anon',
        'public.maintenance_job_runs',
        'SELECT'
    )
    THEN

        RAISE EXCEPTION
            'FAIL: Internal maintenance logs exposed';

END IF;


    RAISE NOTICE
        'PASS: Maintenance logs protected';

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - scheduled maintenance assertions completed