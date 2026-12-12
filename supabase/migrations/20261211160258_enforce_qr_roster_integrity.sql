BEGIN;

CREATE FUNCTION public.validate_attendance_token_roster()
    RETURNS TRIGGER
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_roster_status TEXT;
BEGIN

SELECT s.roster_status

INTO v_roster_status

FROM public.hostel_meal_sessions s

WHERE s.id = NEW.session_id

    FOR UPDATE;

IF NOT FOUND THEN

        RAISE EXCEPTION
            'Invalid meal session'
            USING ERRCODE = '22023';

END IF;

    IF v_roster_status IS DISTINCT FROM 'captured' THEN

        RAISE EXCEPTION
            'QR attendance requires a valid captured meal roster'
            USING ERRCODE = '55000';

END IF;

RETURN NEW;

END;
$$;


REVOKE ALL ON FUNCTION
    public.validate_attendance_token_roster()
    FROM PUBLIC, anon, authenticated;


CREATE TRIGGER enforce_attendance_token_roster

    BEFORE INSERT
    ON public.hostel_attendance_tokens

    FOR EACH ROW

    EXECUTE FUNCTION
        public.validate_attendance_token_roster();


-- Invalidate previously generated tokens
-- associated with unreliable rosters.

DELETE FROM public.hostel_attendance_tokens t

    USING public.hostel_meal_sessions s

WHERE t.session_id = s.id

  AND s.roster_status <> 'captured';

COMMIT;