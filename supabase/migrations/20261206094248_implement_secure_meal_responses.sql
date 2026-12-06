-- MealCheck: Secure Session-Based Meal Responses

-- 1. Create the new response table.

CREATE TABLE public.hostel_meal_responses (
                                              id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                              session_id UUID NOT NULL
                                                  REFERENCES public.hostel_meal_sessions(id)
                                                      ON DELETE RESTRICT,

                                              student_id UUID NOT NULL
                                                  REFERENCES public.profiles(id)
                                                      ON DELETE RESTRICT,

                                              status TEXT NOT NULL DEFAULT 'pending'
                                                  CHECK (status IN ('eating', 'skipping', 'pending')),

                                              checked_in BOOLEAN NOT NULL DEFAULT FALSE,

                                              checked_in_at TIMESTAMPTZ,

                                              declared_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                              UNIQUE (session_id, student_id),

                                              CONSTRAINT valid_hostel_meal_attendance
                                                  CHECK (
                                                      (
                                                          checked_in = FALSE
                                                              AND checked_in_at IS NULL
                                                          )
                                                          OR
                                                      (
                                                          checked_in = TRUE
                                                              AND checked_in_at IS NOT NULL
                                                              AND status = 'eating'
                                                          )
                                                      )
);


-- 2. Create indexes.

CREATE INDEX hostel_meal_responses_student_idx
    ON public.hostel_meal_responses(student_id);

CREATE INDEX hostel_meal_responses_session_status_idx
    ON public.hostel_meal_responses(session_id, status);


-- 3. Enable Row Level Security.

ALTER TABLE public.hostel_meal_responses
    ENABLE ROW LEVEL SECURITY;


-- 4. Prevent direct frontend modifications.

REVOKE ALL ON TABLE public.hostel_meal_responses
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.hostel_meal_responses
    TO authenticated;


-- 5. Create secure response visibility.

CREATE POLICY "Read authorized hostel meal responses"
ON public.hostel_meal_responses
FOR SELECT
               TO authenticated
               USING (
               (
               student_id = auth.uid()
               AND public.current_institution_id() IS NOT NULL
               )
               OR
               (
               public.is_admin()
               AND EXISTS (
               SELECT 1
               FROM public.hostel_meal_sessions s
               WHERE s.id = session_id
               AND public.can_access_hostel(s.hostel_id)
               )
               )
               );


-- 6. Internal student authorization helper.

CREATE OR REPLACE FUNCTION public.is_hostel_student(
    p_hostel_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'student'
      AND p.is_active = TRUE
      AND p.hostel_id = p_hostel_id
      AND public.can_access_hostel(p_hostel_id)
);
$$;

REVOKE ALL ON FUNCTION public.is_hostel_student(UUID)
    FROM PUBLIC, anon, authenticated;


-- 7. Secure meal declaration RPC.

CREATE OR REPLACE FUNCTION public.declare_hostel_meal(
    p_session_id UUID,
    p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_student_id UUID;
    v_session public.hostel_meal_sessions%ROWTYPE;
    v_timezone TEXT;
    v_now TIMESTAMPTZ;
BEGIN

    v_student_id := auth.uid();

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
END IF;

    IF p_status IS NULL
       OR p_status NOT IN ('eating', 'skipping', 'pending')
    THEN
        RAISE EXCEPTION 'Invalid meal declaration';
END IF;

SELECT *
INTO v_session
FROM public.hostel_meal_sessions
WHERE id = p_session_id
    FOR UPDATE;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid meal session';
END IF;

    IF NOT public.is_hostel_student(v_session.hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized meal declaration'
            USING ERRCODE = '42501';
END IF;

SELECT i.timezone
INTO v_timezone
FROM public.hostels h
         JOIN public.institutions i
              ON i.id = h.institution_id
WHERE h.id = v_session.hostel_id;

v_now := clock_timestamp();

    IF v_session.meal_date <>
        (v_now AT TIME ZONE v_timezone)::DATE
    THEN
        RAISE EXCEPTION 'Meal session is not for today';
END IF;

    IF v_now >= v_session.declaration_cutoff
       OR v_session.manual_phase <> 'open'
    THEN
        RAISE EXCEPTION 'Meal declarations are closed';
END IF;

INSERT INTO public.hostel_meal_responses (
    session_id,
    student_id,
    status,
    declared_at,
    updated_at
)
VALUES (
           p_session_id,
           v_student_id,
           p_status,
           v_now,
           v_now
       )
    ON CONFLICT (session_id, student_id)
    DO UPDATE SET
    status = EXCLUDED.status,
               declared_at = EXCLUDED.declared_at,
               updated_at = EXCLUDED.updated_at
       WHERE public.hostel_meal_responses.checked_in = FALSE;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Attendance already recorded';
END IF;

END;
$$;


-- 8. Secure attendance recording RPC.

CREATE OR REPLACE FUNCTION public.check_in_hostel_meal(
    p_session_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_student_id UUID;
    v_session public.hostel_meal_sessions%ROWTYPE;
    v_now TIMESTAMPTZ;
BEGIN

    v_student_id := auth.uid();

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
END IF;

SELECT *
INTO v_session
FROM public.hostel_meal_sessions
WHERE id = p_session_id
    FOR UPDATE;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid meal session';
END IF;

    IF NOT public.is_hostel_student(v_session.hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized attendance request'
            USING ERRCODE = '42501';
END IF;

    v_now := clock_timestamp();

    IF v_session.manual_phase = 'closed'
       OR v_now < v_session.service_start
       OR v_now >= v_session.service_end
    THEN
        RAISE EXCEPTION 'Attendance window is closed';
END IF;

UPDATE public.hostel_meal_responses
SET
    checked_in = TRUE,
    checked_in_at = v_now,
    updated_at = v_now
WHERE session_id = p_session_id
  AND student_id = v_student_id
  AND status = 'eating'
  AND checked_in = FALSE;

IF NOT FOUND THEN
        RAISE EXCEPTION
            'Meal not confirmed or attendance already recorded';
END IF;

END;
$$;


-- 9. Secure the public RPC functions.

REVOKE ALL ON FUNCTION public.declare_hostel_meal(
    UUID, TEXT
    )
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.check_in_hostel_meal(
    UUID
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.declare_hostel_meal(
    UUID, TEXT
)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.check_in_hostel_meal(
    UUID
)
TO authenticated;


-- 10. Disable legacy feedback insertion until
-- feedback is connected to the new meal sessions.

REVOKE INSERT ON TABLE public.meal_feedback
    FROM PUBLIC, anon, authenticated;

-- End of migration.
