BEGIN;

-- Actual food preparation, service and waste records.

CREATE TABLE public.hostel_meal_waste (
                                          session_id UUID PRIMARY KEY
                                              REFERENCES public.hostel_meal_sessions(id)
                                                  ON DELETE RESTRICT,

                                          prepared_portions INTEGER NOT NULL
                                              CHECK (prepared_portions BETWEEN 0 AND 100000),

                                          served_portions INTEGER NOT NULL
                                              CHECK (served_portions BETWEEN 0 AND 100000),

                                          discarded_weight_kg NUMERIC(12, 3) NOT NULL
                                              CHECK (
                                                  discarded_weight_kg BETWEEN 0 AND 100000
                                                  ),

                                          cost_per_portion NUMERIC(10, 2)
                                              CHECK (
                                                  cost_per_portion BETWEEN 0 AND 100000
                                                  ),

                                          notes TEXT NOT NULL DEFAULT ''
                                              CHECK (char_length(notes) <= 1000),

                                          created_by UUID NOT NULL
                                              REFERENCES public.profiles(id)
                                                  ON DELETE RESTRICT,

                                          updated_by UUID NOT NULL
                                              REFERENCES public.profiles(id)
                                                  ON DELETE RESTRICT,

                                          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                          CONSTRAINT valid_served_portions
                                              CHECK (
                                                  served_portions <= prepared_portions
                                                  )
);

ALTER TABLE public.hostel_meal_waste
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.hostel_meal_waste
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.hostel_meal_waste
    TO authenticated;


-- Only authorized administrators can read waste records.

CREATE POLICY read_authorized_meal_waste
ON public.hostel_meal_waste
FOR SELECT
               TO authenticated
               USING (
               public.is_admin()
               AND EXISTS (
               SELECT 1
               FROM public.hostel_meal_sessions s
               WHERE s.id = session_id
               AND public.can_access_hostel(s.hostel_id)
               )
               );


-- Secure creation and correction of meal waste records.

CREATE OR REPLACE FUNCTION public.record_hostel_meal_waste(
    p_session_id UUID,
    p_prepared_portions INTEGER,
    p_served_portions INTEGER,
    p_discarded_weight_kg NUMERIC,
    p_cost_per_portion NUMERIC DEFAULT NULL,
    p_notes TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_session public.hostel_meal_sessions%ROWTYPE;
    v_notes TEXT;
    v_now TIMESTAMPTZ;
BEGIN

    IF NOT public.is_admin() THEN

        RAISE EXCEPTION
            'Administrator access required'
            USING ERRCODE = '42501';

END IF;

SELECT *
INTO v_session
FROM public.hostel_meal_sessions
WHERE id = p_session_id
    FOR UPDATE;

IF NOT FOUND
       OR NOT public.can_access_hostel(v_session.hostel_id)
    THEN

        RAISE EXCEPTION
            'Unauthorized meal session'
            USING ERRCODE = '42501';

END IF;

    v_now := clock_timestamp();

    -- Waste is recorded after meal service finishes.

    IF v_now < v_session.service_start
       OR (
           v_session.manual_phase <> 'closed'
           AND v_now < v_session.service_end
       )
    THEN

        RAISE EXCEPTION
            'Meal service must finish before recording waste'
            USING ERRCODE = '22023';

END IF;

    IF p_prepared_portions IS NULL
       OR p_prepared_portions NOT BETWEEN 0 AND 100000
    THEN

        RAISE EXCEPTION
            'Invalid prepared portion count'
            USING ERRCODE = '22023';

END IF;

    IF p_served_portions IS NULL
       OR p_served_portions NOT BETWEEN 0 AND
           p_prepared_portions
    THEN

        RAISE EXCEPTION
            'Served portions cannot exceed prepared portions'
            USING ERRCODE = '22023';

END IF;

    IF p_discarded_weight_kg IS NULL
       OR p_discarded_weight_kg NOT BETWEEN 0 AND 100000
    THEN

        RAISE EXCEPTION
            'Invalid discarded food weight'
            USING ERRCODE = '22023';

END IF;

    IF p_cost_per_portion IS NOT NULL
       AND p_cost_per_portion NOT BETWEEN 0 AND 100000
    THEN

        RAISE EXCEPTION
            'Invalid cost per portion'
            USING ERRCODE = '22023';

END IF;

    v_notes := trim(coalesce(p_notes, ''));

    IF char_length(v_notes) > 1000 THEN

        RAISE EXCEPTION
            'Notes cannot exceed 1000 characters'
            USING ERRCODE = '22023';

END IF;

INSERT INTO public.hostel_meal_waste (
    session_id,
    prepared_portions,
    served_portions,
    discarded_weight_kg,
    cost_per_portion,
    notes,
    created_by,
    updated_by
)
VALUES (
           p_session_id,
           p_prepared_portions,
           p_served_portions,
           p_discarded_weight_kg,
           p_cost_per_portion,
           v_notes,
           auth.uid(),
           auth.uid()
       )
    ON CONFLICT (session_id)
    DO UPDATE SET
    prepared_portions = EXCLUDED.prepared_portions,
               served_portions = EXCLUDED.served_portions,
               discarded_weight_kg = EXCLUDED.discarded_weight_kg,
               cost_per_portion = EXCLUDED.cost_per_portion,
               notes = EXCLUDED.notes,
               updated_by = auth.uid(),
               updated_at = clock_timestamp();

END;
$$;

REVOKE ALL ON FUNCTION public.record_hostel_meal_waste(
    UUID, INTEGER, INTEGER, NUMERIC, NUMERIC, TEXT
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_hostel_meal_waste(
    UUID, INTEGER, INTEGER, NUMERIC, NUMERIC, TEXT
)
TO authenticated;


-- Retrieve completed meal sessions and their waste records.
-- Unrecorded meals are returned with NULL measurement values.

CREATE OR REPLACE FUNCTION public.get_hostel_waste_history(
    p_hostel_id UUID,
    p_days INTEGER DEFAULT 30
)
RETURNS TABLE (
    session_id UUID,
    meal_id TEXT,
    meal_date DATE,
    menu_title TEXT,
    recorded BOOLEAN,
    prepared_portions INTEGER,
    served_portions INTEGER,
    surplus_portions INTEGER,
    discarded_weight_kg NUMERIC,
    cost_per_portion NUMERIC,
    estimated_surplus_cost NUMERIC,
    utilization_percent NUMERIC,
    notes TEXT,
    recorded_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_today DATE;
    v_timezone TEXT;
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN

        RAISE EXCEPTION
            'Unauthorized waste history access'
            USING ERRCODE = '42501';

END IF;

    IF p_days IS NULL
       OR p_days NOT BETWEEN 1 AND 90
    THEN

        RAISE EXCEPTION
            'History must cover 1 to 90 days'
            USING ERRCODE = '22023';

END IF;

SELECT i.timezone
INTO STRICT v_timezone
FROM public.hostels h
    JOIN public.institutions i
ON i.id = h.institution_id
WHERE h.id = p_hostel_id;

v_today := (
        NOW() AT TIME ZONE v_timezone
    )::DATE;

RETURN QUERY
SELECT
    s.id,
    s.meal_id,
    s.meal_date,
    s.menu_title,

    w.session_id IS NOT NULL,

    w.prepared_portions,
    w.served_portions,

    w.prepared_portions - w.served_portions,

    w.discarded_weight_kg,
    w.cost_per_portion,

    ROUND(
            (
                w.prepared_portions -
                w.served_portions
                ) * w.cost_per_portion,
            2
    ),

    ROUND(
            w.served_portions::NUMERIC * 100 /
            NULLIF(w.prepared_portions, 0),
            2
    ),

    w.notes,
    w.created_at,
    w.updated_at

FROM public.hostel_meal_sessions s

         LEFT JOIN public.hostel_meal_waste w
                   ON w.session_id = s.id

WHERE s.hostel_id = p_hostel_id

  AND s.meal_date BETWEEN
    v_today - (p_days - 1)
    AND v_today

  AND s.service_start <= NOW()

  AND (
    s.manual_phase = 'closed'
        OR s.service_end <= NOW()
    )

ORDER BY
    s.meal_date DESC,
    s.service_start DESC;

END;
$$;

REVOKE ALL ON FUNCTION public.get_hostel_waste_history(
    UUID, INTEGER
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_hostel_waste_history(
    UUID, INTEGER
)
TO authenticated;

COMMIT;