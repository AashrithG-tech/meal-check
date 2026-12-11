BEGIN;

-- =====================================================
-- 1. ENABLE POSTGRES CRON
-- =====================================================

CREATE EXTENSION IF NOT EXISTS pg_cron
WITH SCHEMA pg_catalog;


-- =====================================================
-- 2. PROTECT SCHEDULER ACCESS
-- =====================================================

REVOKE ALL ON SCHEMA cron
    FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA cron
TO postgres;


-- =====================================================
-- 3. REGISTER THE MAINTENANCE JOB
-- =====================================================

SELECT cron.schedule(
               'mealcheck-maintenance',
               '*/5 * * * *',
               $job$
                   SELECT public.run_mealcheck_maintenance();
$job$
);


-- =====================================================
-- 4. CLEAN UP OLD SCHEDULER EXECUTION HISTORY
-- =====================================================

SELECT cron.schedule(
               'mealcheck-cron-history-cleanup',
               '15 2 * * *',
               $job$
                   DELETE FROM cron.job_run_details
        WHERE end_time <
            clock_timestamp() - INTERVAL '30 days';
$job$
);

COMMIT;