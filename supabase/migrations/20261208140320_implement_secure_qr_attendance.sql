BEGIN;

CREATE TABLE public.hostel_attendance_tokens (
                                                 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                                 session_id UUID NOT NULL
                                                     REFERENCES public.hostel_meal_sessions(id)
                                                         ON DELETE CASCADE,

                                                 token_hash BYTEA NOT NULL UNIQUE,

                                                 created_by UUID NOT NULL
                                                     REFERENCES public.profiles(id)
                                                         ON DELETE RESTRICT,

                                                 created_at TIMESTAMPTZ NOT NULL
                                                                     DEFAULT clock_timestamp(),

                                                 expires_at TIMESTAMPTZ NOT NULL,

                                                 CHECK (expires_at > created_at)
);

CREATE INDEX hostel_attendance_tokens_session_idx
    ON public.hostel_attendance_tokens (
                                        session_id,
                                        expires_at
        );

ALTER TABLE public.hostel_attendance_tokens
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.hostel_attendance_tokens
    FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION public.generate_attendance_token(
    p_session_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_session public.hostel_meal_sessions%ROWTYPE;
    v_token TEXT;
    v_now TIMESTAMPTZ;
    v_expires_at TIMESTAMPTZ;
BEGIN

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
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
        RAISE EXCEPTION 'Unauthorized meal session'
            USING ERRCODE = '42501';
END IF;

    v_now := clock_timestamp();

    IF v_session.manual_phase = 'closed'
       OR v_now < v_session.service_start
       OR v_now >= v_session.service_end
    THEN
        RAISE EXCEPTION 'Attendance is not open';
END IF;

DELETE FROM public.hostel_attendance_tokens
WHERE session_id = p_session_id
  AND expires_at <= v_now;

IF (
SELECT count(*)
FROM public.hostel_attendance_tokens
WHERE session_id = p_session_id
  AND expires_at > v_now
    ) >= 5
    THEN
        RAISE EXCEPTION 'Too many active attendance tokens'
            USING ERRCODE = '54000';
END IF;

    v_token :=
        replace(gen_random_uuid()::TEXT, '-', '') ||
        replace(gen_random_uuid()::TEXT, '-', '');

    v_expires_at := LEAST(
        v_now + INTERVAL '30 seconds',
        v_session.service_end
    );

INSERT INTO public.hostel_attendance_tokens (
    session_id,
    token_hash,
    created_by,
    created_at,
    expires_at
)
VALUES (
           p_session_id,
           sha256(convert_to(v_token, 'UTF8')),
           auth.uid(),
           v_now,
           v_expires_at
       );

RETURN jsonb_build_object(
        'session_id', p_session_id,
        'token', v_token,
        'expires_at', v_expires_at,
        'server_time', v_now
       );

END;
$$;

REVOKE ALL ON FUNCTION public.generate_attendance_token(UUID)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.generate_attendance_token(UUID)
TO authenticated;


CREATE OR REPLACE FUNCTION public.check_in_with_qr(
    p_session_id UUID,
    p_token TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_session public.hostel_meal_sessions%ROWTYPE;
    v_now TIMESTAMPTZ;
BEGIN

    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'student'
          AND is_active = TRUE
    )
    THEN
        RAISE EXCEPTION 'Active student account required'
            USING ERRCODE = '42501';
END IF;

    IF p_token IS NULL
       OR char_length(p_token) <> 64
       OR p_token !~ '^[0-9a-f]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid QR token'
            USING ERRCODE = '22023';
END IF;

SELECT *
INTO v_session
FROM public.hostel_meal_sessions
WHERE id = p_session_id
    FOR UPDATE;

IF NOT FOUND
       OR NOT public.can_access_hostel(v_session.hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized meal session'
            USING ERRCODE = '42501';
END IF;

    v_now := clock_timestamp();

    IF v_session.manual_phase = 'closed'
       OR v_now < v_session.service_start
       OR v_now >= v_session.service_end
    THEN
        RAISE EXCEPTION 'Attendance is not open';
END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_attendance_tokens t
        WHERE t.session_id = p_session_id
          AND t.token_hash =
              sha256(convert_to(p_token, 'UTF8'))
          AND t.expires_at > v_now
    )
    THEN
        RAISE EXCEPTION 'QR code is invalid or expired'
            USING ERRCODE = '22023';
END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_session_students r
        WHERE r.session_id = p_session_id
          AND r.student_id = auth.uid()
    )
    THEN
        RAISE EXCEPTION 'Student is not eligible for this meal'
            USING ERRCODE = '42501';
END IF;

    PERFORM public.check_in_hostel_meal(p_session_id);

END;
$$;

REVOKE ALL ON FUNCTION public.check_in_with_qr(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.check_in_with_qr(UUID, TEXT)
TO authenticated;

COMMIT;