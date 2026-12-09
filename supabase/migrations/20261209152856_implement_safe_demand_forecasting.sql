BEGIN;

-- Pure, deterministic meal demand calculation.
-- Kept separate for independent regression testing.

CREATE OR REPLACE FUNCTION public.calculate_meal_demand(
    p_total BIGINT,
    p_confirmed BIGINT,
    p_skipping BIGINT,
    p_pending BIGINT,
    p_buffer_percent INTEGER DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
v_coverage NUMERIC;
    v_recommended BIGINT;
    v_buffer BIGINT;
    v_confidence TEXT;
BEGIN

    IF p_total IS NULL
       OR p_confirmed IS NULL
       OR p_skipping IS NULL
       OR p_pending IS NULL
       OR p_total < 0
       OR p_confirmed < 0
       OR p_skipping < 0
       OR p_pending < 0
       OR p_total > 1000000
       OR p_confirmed > p_total
       OR p_skipping > p_total
       OR p_pending > p_total
       OR p_confirmed + p_skipping + p_pending
           <> p_total
    THEN

        RAISE EXCEPTION
            'Invalid meal demand counts'
            USING ERRCODE = '22023';

END IF;

    IF p_buffer_percent IS NULL
       OR p_buffer_percent NOT BETWEEN 0 AND 100
    THEN

        RAISE EXCEPTION
            'Invalid preparation buffer'
            USING ERRCODE = '22023';

END IF;

    IF p_total = 0 THEN

        RETURN jsonb_build_object(
            'recommended_portions', 0,
            'minimum_confirmed_demand', 0,
            'maximum_possible_demand', 0,
            'additional_buffer', 0,
            'declaration_coverage', NULL,
            'confidence', 'no-roster'
        );

END IF;

    v_coverage := ROUND(
        (p_confirmed + p_skipping)::NUMERIC
            * 100 / p_total,
        2
    );

    -- Conservative fallback:
    -- Every undecided student may still require food.

    v_recommended := p_confirmed + p_pending;

    -- Optional extra capacity above the conservative
    -- target, capped at the total captured roster.

    v_buffer := LEAST(
        p_skipping,
        CEIL(
            v_recommended::NUMERIC *
            p_buffer_percent / 100
        )::BIGINT
    );

    v_recommended := v_recommended + v_buffer;

    -- Confidence describes declaration completeness,
    -- not statistically calibrated forecast accuracy.

    v_confidence := CASE
        WHEN v_coverage >= 95 THEN 'high'
        WHEN v_coverage >= 75 THEN 'moderate'
        ELSE 'low'
END;

RETURN jsonb_build_object(
        'recommended_portions', v_recommended,
        'minimum_confirmed_demand', p_confirmed,
        'maximum_possible_demand',
        p_confirmed + p_pending,
        'additional_buffer', v_buffer,
        'declaration_coverage', v_coverage,
        'confidence', v_confidence
       );

END;
$$;

REVOKE ALL ON FUNCTION public.calculate_meal_demand(
    BIGINT, BIGINT, BIGINT, BIGINT, INTEGER
    )
    FROM PUBLIC, anon, authenticated;


-- Administrator-facing forecasting endpoint.

CREATE OR REPLACE FUNCTION public.get_hostel_demand_forecast(
    p_hostel_id UUID,
    p_buffer_percent INTEGER DEFAULT 5
)
RETURNS TABLE (
    session_id UUID,
    meal_id TEXT,
    meal_date DATE,
    phase TEXT,
    total_students BIGINT,
    confirmed_students BIGINT,
    skipping_students BIGINT,
    pending_students BIGINT,
    recommended_portions BIGINT,
    minimum_confirmed_demand BIGINT,
    maximum_possible_demand BIGINT,
    additional_buffer BIGINT,
    declaration_coverage NUMERIC,
    confidence TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN

        RAISE EXCEPTION
            'Unauthorized demand forecasting'
            USING ERRCODE = '42501';

END IF;

    IF p_buffer_percent IS NULL
       OR p_buffer_percent NOT BETWEEN 0 AND 100
    THEN

        RAISE EXCEPTION
            'Invalid preparation buffer'
            USING ERRCODE = '22023';

END IF;

RETURN QUERY

    WITH analytics AS (

        SELECT *
        FROM public.get_hostel_meal_analytics(
            p_hostel_id,
            p_buffer_percent
        )

    ),

    forecasts AS (

        SELECT
            a.*,

            CASE

                WHEN a.total_students IS NULL
                  OR a.pending_students IS NULL
                  OR a.phase = 'closed'

                THEN NULL::JSONB

                ELSE public.calculate_meal_demand(
                    a.total_students,
                    a.confirmed_students,
                    a.skipping_students,
                    a.pending_students,
                    p_buffer_percent
                )

            END AS forecast

        FROM analytics a

    )

SELECT

    f.session_id,
    f.meal_id,
    f.meal_date,
    f.phase,

    f.total_students,
    f.confirmed_students,
    f.skipping_students,
    f.pending_students,

    (f.forecast->>'recommended_portions')::BIGINT,

    (f.forecast->>'minimum_confirmed_demand')::BIGINT,

    (f.forecast->>'maximum_possible_demand')::BIGINT,

    (f.forecast->>'additional_buffer')::BIGINT,

    (f.forecast->>'declaration_coverage')::NUMERIC,

    CASE
        WHEN f.phase = 'closed' THEN 'completed'
        WHEN f.forecast IS NULL THEN 'unavailable'
        ELSE f.forecast->>'confidence'
        END

FROM forecasts f;

END;
$$;

REVOKE ALL ON FUNCTION public.get_hostel_demand_forecast(
    UUID, INTEGER
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_hostel_demand_forecast(
    UUID, INTEGER
)
TO authenticated;

COMMIT;