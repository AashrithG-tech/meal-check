-- MealCheck: Fix first-call analytics initialization

BEGIN;

DO $migration$
DECLARE
v_definition TEXT;
    v_updated_definition TEXT;
BEGIN

    -- Retrieve the currently installed analytics function.

SELECT pg_get_functiondef(
               'public.get_hostel_meal_analytics(uuid,integer)'
                   ::regprocedure
       )
INTO v_definition;

-- Ensure daily sessions are initialized in a separate
-- SQL statement before querying analytics.

v_updated_definition := regexp_replace(
        v_definition,
        'RETURN[[:space:]]+QUERY',
        E'PERFORM public.get_hostel_meal_state(p_hostel_id);\n\n    RETURN QUERY',
        'i'
    );

    -- Prevent silently applying an unsuccessful patch.

    IF v_updated_definition IS NOT DISTINCT FROM v_definition
    THEN
        RAISE EXCEPTION
            'Analytics initialization patch could not be applied';
END IF;

EXECUTE v_updated_definition;

RAISE NOTICE
        'PASS: Analytics session initialization updated';

END;
$migration$;


-- Preserve restricted function permissions.

REVOKE ALL ON FUNCTION
    public.get_hostel_meal_analytics(UUID, INTEGER)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_hostel_meal_analytics(UUID, INTEGER)
TO authenticated;

COMMIT;