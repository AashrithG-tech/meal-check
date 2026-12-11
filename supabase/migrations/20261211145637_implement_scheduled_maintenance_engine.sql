BEGIN;

-- =====================================================
-- 1. MAINTENANCE EXECUTION HISTORY
-- =====================================================

CREATE TABLE public.maintenance_job_runs (

                                             id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                             job_name TEXT NOT NULL,

                                             status TEXT NOT NULL
                                                 CHECK (
                                                     status IN (
                                                                'running',
                                                                'success',
                                                                'partial_failure',
                                                                'failed',
                                                                'skipped'
                                                         )
                                                     ),

                                             hostels_processed INTEGER NOT NULL DEFAULT 0,

                                             hostels_failed INTEGER NOT NULL DEFAULT 0,

                                             sessions_created INTEGER NOT NULL DEFAULT 0,

                                             notifications_created INTEGER NOT NULL DEFAULT 0,

                                             expired_tokens_deleted INTEGER NOT NULL DEFAULT 0,

                                             error_details JSONB NOT NULL DEFAULT '[]'::JSONB,

                                             started_at TIMESTAMPTZ NOT NULL
                                                 DEFAULT clock_timestamp(),

                                             completed_at TIMESTAMPTZ

);

CREATE INDEX maintenance_job_runs_started_idx
    ON public.maintenance_job_runs (
                                    started_at DESC
        );

ALTER TABLE public.maintenance_job_runs
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.maintenance_job_runs
    FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 2. GLOBAL MAINTENANCE ENGINE
-- =====================================================

CREATE FUNCTION public.run_mealcheck_maintenance()
    RETURNS JSONB
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_run_id UUID;
    v_hostel RECORD;
    v_today DATE;

    v_before BIGINT;
    v_after BIGINT;

    v_hostels_processed INTEGER := 0;
    v_hostels_failed INTEGER := 0;
    v_sessions_created INTEGER := 0;
    v_notifications_created INTEGER := 0;
    v_tokens_deleted INTEGER := 0;

    v_hostel_sessions INTEGER;
    v_hostel_notifications INTEGER;

    v_errors JSONB := '[]'::JSONB;

    v_status TEXT;
    v_error_message TEXT;
    v_error_state TEXT;

BEGIN

    -- Prevent overlapping maintenance executions.

    IF NOT pg_try_advisory_xact_lock(
        hashtextextended(
            'mealcheck-global-maintenance',
            0
        )
    )
    THEN

        RETURN jsonb_build_object(
            'status', 'skipped',
            'reason', 'Maintenance already running'
        );

END IF;


INSERT INTO public.maintenance_job_runs (
    job_name,
    status
)
VALUES (
           'mealcheck-maintenance',
           'running'
       )
    RETURNING id INTO v_run_id;


-- Process active hostels independently.

FOR v_hostel IN

SELECT
    h.id,
    i.timezone

FROM public.hostels h

         JOIN public.institutions i
              ON i.id = h.institution_id

WHERE h.is_active = TRUE
  AND i.is_active = TRUE

ORDER BY h.id

    LOOP

BEGIN

            v_today := (
                clock_timestamp()
                AT TIME ZONE v_hostel.timezone
            )::DATE;

            -- Count existing sessions.

SELECT COUNT(*)
INTO v_before

FROM public.hostel_meal_sessions s

WHERE s.hostel_id = v_hostel.id
  AND s.meal_date = v_today;


-- Reuse the existing idempotent session engine.

PERFORM public.ensure_hostel_meal_sessions(
                v_hostel.id,
                v_today
            );


SELECT COUNT(*)
INTO v_after

FROM public.hostel_meal_sessions s

WHERE s.hostel_id = v_hostel.id
  AND s.meal_date = v_today;


v_hostel_sessions :=
                GREATEST(v_after - v_before, 0)::INTEGER;


            -- Generate eligible notifications.

            v_hostel_notifications :=
                public.generate_hostel_notifications(
                    v_hostel.id
                );


            -- Update counters only after both operations
            -- have completed successfully.

            v_sessions_created :=
                v_sessions_created + v_hostel_sessions;

            v_notifications_created :=
                v_notifications_created +
                v_hostel_notifications;

            v_hostels_processed :=
                v_hostels_processed + 1;


EXCEPTION
            WHEN OTHERS THEN

                GET STACKED DIAGNOSTICS
                    v_error_message = MESSAGE_TEXT,
                    v_error_state = RETURNED_SQLSTATE;

                v_hostels_failed :=
                    v_hostels_failed + 1;

                v_errors := v_errors ||
                    jsonb_build_array(
                        jsonb_build_object(
                            'hostel_id', v_hostel.id,
                            'sqlstate', v_error_state,
                            'message', v_error_message
                        )
                    );

                -- Continue processing other hostels.

END;

END LOOP;


    -- Remove expired attendance tokens globally.

DELETE FROM public.hostel_attendance_tokens
WHERE expires_at <= clock_timestamp();

GET DIAGNOSTICS
    v_tokens_deleted = ROW_COUNT;


-- Determine the execution result.

v_status := CASE

        WHEN v_hostels_failed = 0
            THEN 'success'

        WHEN v_hostels_processed = 0
            THEN 'failed'

        ELSE 'partial_failure'

END;


UPDATE public.maintenance_job_runs

SET
    status = v_status,

    hostels_processed =
        v_hostels_processed,

    hostels_failed =
        v_hostels_failed,

    sessions_created =
        v_sessions_created,

    notifications_created =
        v_notifications_created,

    expired_tokens_deleted =
        v_tokens_deleted,

    error_details = v_errors,

    completed_at = clock_timestamp()

WHERE id = v_run_id;


-- Keep maintenance logs for thirty days.

DELETE FROM public.maintenance_job_runs
WHERE started_at <
      clock_timestamp() - INTERVAL '30 days';


RETURN jsonb_build_object(

        'run_id', v_run_id,

        'status', v_status,

        'hostels_processed',
        v_hostels_processed,

        'hostels_failed',
        v_hostels_failed,

        'sessions_created',
        v_sessions_created,

        'notifications_created',
        v_notifications_created,

        'expired_tokens_deleted',
        v_tokens_deleted,

        'errors', v_errors

       );

END;
$$;


-- Only trusted database roles may execute maintenance.

REVOKE ALL ON FUNCTION
    public.run_mealcheck_maintenance()
    FROM PUBLIC, anon, authenticated;

COMMIT;