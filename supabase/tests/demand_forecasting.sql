\set ON_ERROR_STOP on

BEGIN;

DO $$
DECLARE
v_result JSONB;
BEGIN

    -- Low declaration coverage.
    -- Reserve capacity for all undecided students.

    v_result := public.calculate_meal_demand(
        100, 20, 10, 70, 5
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 95
       OR (v_result->>'declaration_coverage')::NUMERIC
        IS DISTINCT FROM 30
       OR v_result->>'confidence'
        IS DISTINCT FROM 'low'
    THEN
        RAISE EXCEPTION
            'Low coverage forecast incorrect';
END IF;

    RAISE NOTICE
        'PASS: Low coverage protected';

    -- Nobody has responded.

    v_result := public.calculate_meal_demand(
        100, 0, 0, 100, 5
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 100
    THEN
        RAISE EXCEPTION
            'No-response fallback incorrect';
END IF;

    RAISE NOTICE
        'PASS: No-response fallback';

    -- Full declaration coverage.

    v_result := public.calculate_meal_demand(
        100, 80, 20, 0, 5
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 84
       OR v_result->>'confidence'
        IS DISTINCT FROM 'high'
    THEN
        RAISE EXCEPTION
            'Full coverage forecast incorrect';
END IF;

    RAISE NOTICE
        'PASS: Full coverage forecast';

    -- Buffer cannot exceed roster size.

    v_result := public.calculate_meal_demand(
        100, 95, 5, 0, 30
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 100
    THEN
        RAISE EXCEPTION
            'Roster cap not enforced';
END IF;

    RAISE NOTICE
        'PASS: Roster capacity cap';

    -- Everyone is skipping.

    v_result := public.calculate_meal_demand(
        100, 0, 100, 0, 5
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 0
    THEN
        RAISE EXCEPTION
            'All-skipping forecast incorrect';
END IF;

    RAISE NOTICE
        'PASS: All-skipping forecast';

    -- Empty roster.

    v_result := public.calculate_meal_demand(
        0, 0, 0, 0, 5
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 0
       OR v_result->>'confidence'
        IS DISTINCT FROM 'no-roster'
    THEN
        RAISE EXCEPTION
            'Empty roster forecast incorrect';
END IF;

    RAISE NOTICE
        'PASS: Empty roster handled';

    -- Disable buffer.

    v_result := public.calculate_meal_demand(
        100, 80, 10, 10, 0
    );

    IF (v_result->>'recommended_portions')::INTEGER
        IS DISTINCT FROM 90
    THEN
        RAISE EXCEPTION
            'Zero buffer forecast incorrect';
END IF;

    RAISE NOTICE
        'PASS: Zero buffer respected';

    -- Reject inconsistent counts.

BEGIN

        PERFORM public.calculate_meal_demand(
            100, 80, 30, 10, 5
        );

        RAISE EXCEPTION
            'Inconsistent counts accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Inconsistent counts rejected';

END;

    -- Reject negative counts.

BEGIN

        PERFORM public.calculate_meal_demand(
            100, -1, 20, 81, 5
        );

        RAISE EXCEPTION
            'Negative counts accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Negative counts rejected';

END;

    -- Reject invalid buffer.

BEGIN

        PERFORM public.calculate_meal_demand(
            100, 80, 20, 0, 101
        );

        RAISE EXCEPTION
            'Invalid buffer accepted';

EXCEPTION
        WHEN SQLSTATE '22023' THEN

            RAISE NOTICE
                'PASS: Invalid buffer rejected';

END;

    -- Verify public API permissions.

    IF has_function_privilege(
        'anon',
        'public.get_hostel_demand_forecast(uuid,integer)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION
            'Anonymous forecasting access exposed';
END IF;

    RAISE NOTICE
        'PASS: Anonymous forecasting blocked';

    IF has_function_privilege(
        'authenticated',
        'public.calculate_meal_demand(bigint,bigint,bigint,bigint,integer)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION
            'Internal calculation function exposed';
END IF;

    RAISE NOTICE
        'PASS: Internal calculation protected';

END;
$$;

ROLLBACK;

\echo 1..1
\echo ok 1 - demand forecasting assertions completed