-- MealCheck: Session-Based Feedback and History

-- 1. Create the feedback table.

CREATE TABLE public.hostel_meal_feedback (
                                             id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                             session_id UUID NOT NULL,
                                             student_id UUID NOT NULL,

                                             rating INTEGER NOT NULL
                                                 CHECK (rating BETWEEN 1 AND 5),

                                             tags TEXT[] NOT NULL DEFAULT '{}',

                                             comment TEXT NOT NULL DEFAULT ''
                                                 CHECK (char_length(comment) <= 1000),

                                             created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                             UNIQUE (session_id, student_id),

                                             CONSTRAINT hostel_feedback_response_fk
                                                 FOREIGN KEY (session_id, student_id)
                                                     REFERENCES public.hostel_meal_responses(
                                                                                             session_id, student_id
                                                         )
                                                     ON DELETE RESTRICT
);


CREATE INDEX hostel_feedback_session_idx
    ON public.hostel_meal_feedback(session_id);


-- 2. Enable security.

ALTER TABLE public.hostel_meal_feedback
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.hostel_meal_feedback
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.hostel_meal_feedback
    TO authenticated;


CREATE POLICY "Read authorized hostel feedback"
ON public.hostel_meal_feedback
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


-- 3. Secure feedback submission.

CREATE OR REPLACE FUNCTION public.submit_hostel_meal_feedback(
    p_session_id UUID,
    p_rating INTEGER,
    p_tags TEXT[] DEFAULT '{}',
    p_comment TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_session public.hostel_meal_sessions%ROWTYPE;
    v_feedback_id UUID;
    v_now TIMESTAMPTZ;
BEGIN

SELECT *
INTO v_session
FROM public.hostel_meal_sessions
WHERE id = p_session_id
    FOR UPDATE;

IF NOT FOUND
       OR NOT public.is_hostel_student(v_session.hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized feedback request'
            USING ERRCODE = '42501';
END IF;

    IF p_rating IS NULL
       OR p_rating NOT BETWEEN 1 AND 5
    THEN
        RAISE EXCEPTION 'Rating must be between 1 and 5';
END IF;

    IF char_length(COALESCE(p_comment, '')) > 1000 THEN
        RAISE EXCEPTION 'Comment exceeds 1000 characters';
END IF;

    IF cardinality(COALESCE(p_tags, '{}')) > 6
       OR EXISTS (
           SELECT 1
           FROM unnest(COALESCE(p_tags, '{}')) AS t(tag)
           WHERE t.tag IS NULL
              OR t.tag NOT IN (
                  'Excellent Taste',
                  'Hygiene OK',
                  'Good Quantity',
                  'Long Queue',
                  'Less Portions',
                  'Needs Improvement'
              )
       )
    THEN
        RAISE EXCEPTION 'Invalid feedback tags';
END IF;

    v_now := clock_timestamp();

    IF v_now < v_session.service_start
       OR v_now >= v_session.service_end + INTERVAL '24 hours'
    THEN
        RAISE EXCEPTION 'Feedback window is closed';
END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostel_meal_responses r
        WHERE r.session_id = p_session_id
          AND r.student_id = auth.uid()
          AND r.status = 'eating'
          AND r.checked_in = TRUE
    ) THEN
        RAISE EXCEPTION 'Attendance required before feedback';
END IF;

INSERT INTO public.hostel_meal_feedback (
    session_id,
    student_id,
    rating,
    tags,
    comment
)
VALUES (
           p_session_id,
           auth.uid(),
           p_rating,
           COALESCE(p_tags, '{}'),
           trim(COALESCE(p_comment, ''))
       )
    RETURNING id INTO v_feedback_id;

RETURN v_feedback_id;

END;
$$;


-- 4. Student meal history.

CREATE OR REPLACE FUNCTION public.get_student_meal_history(
    p_days INTEGER DEFAULT 30
)
RETURNS TABLE (
    session_id UUID,
    hostel_name TEXT,
    meal_id TEXT,
    meal_date DATE,
    status TEXT,
    checked_in BOOLEAN,
    checked_in_at TIMESTAMPTZ,
    attendance_status TEXT,
    rating INTEGER,
    feedback_submitted BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.institutions i
            ON i.id = p.institution_id
        WHERE p.id = auth.uid()
          AND p.role = 'student'
          AND p.is_active = TRUE
          AND i.is_active = TRUE
    ) THEN
        RAISE EXCEPTION 'Student access required'
            USING ERRCODE = '42501';
END IF;

    IF p_days IS NULL
       OR p_days NOT BETWEEN 1 AND 3650
    THEN
        RAISE EXCEPTION 'Invalid history period';
END IF;

RETURN QUERY
SELECT
    s.id,
    h.name,
    s.meal_id,
    s.meal_date,
    r.status,
    r.checked_in,
    r.checked_in_at,

    CASE
        WHEN r.checked_in THEN 'attended'

        WHEN r.status = 'skipping' THEN 'skipped'

        WHEN r.status = 'eating'
            AND NOW() >= s.service_end
            THEN 'missed'

        WHEN r.status = 'eating'
            THEN 'confirmed'

        ELSE 'pending'
        END,

    f.rating,
    (f.id IS NOT NULL)

FROM public.hostel_meal_responses r

         JOIN public.hostel_meal_sessions s
              ON s.id = r.session_id

         JOIN public.hostels h
              ON h.id = s.hostel_id

         JOIN public.institutions i
              ON i.id = h.institution_id

         LEFT JOIN public.hostel_meal_feedback f
                   ON f.session_id = r.session_id
                       AND f.student_id = r.student_id

WHERE r.student_id = auth.uid()

  AND s.meal_date BETWEEN
    (NOW() AT TIME ZONE i.timezone)::DATE
        - (p_days - 1)
  AND
    (NOW() AT TIME ZONE i.timezone)::DATE

ORDER BY s.meal_date DESC, s.service_start DESC;

END;
$$;


-- 5. Administrator feedback analytics.

CREATE OR REPLACE FUNCTION public.get_hostel_feedback_summary(
    p_hostel_id UUID,
    p_days INTEGER DEFAULT 7
)
RETURNS TABLE (
    total_reviews BIGINT,
    average_rating NUMERIC,
    five_star BIGINT,
    four_star BIGINT,
    three_star BIGINT,
    two_star BIGINT,
    one_star BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized feedback access'
            USING ERRCODE = '42501';
END IF;

    IF p_days IS NULL
       OR p_days NOT BETWEEN 1 AND 3650
    THEN
        RAISE EXCEPTION 'Invalid feedback period';
END IF;

RETURN QUERY
SELECT
    COUNT(f.id),
    ROUND(AVG(f.rating), 2),
    COUNT(f.id) FILTER (WHERE f.rating = 5),
    COUNT(f.id) FILTER (WHERE f.rating = 4),
    COUNT(f.id) FILTER (WHERE f.rating = 3),
    COUNT(f.id) FILTER (WHERE f.rating = 2),
    COUNT(f.id) FILTER (WHERE f.rating = 1)

FROM public.hostel_meal_feedback f

         JOIN public.hostel_meal_sessions s
              ON s.id = f.session_id

         JOIN public.hostels h
              ON h.id = s.hostel_id

         JOIN public.institutions i
              ON i.id = h.institution_id

WHERE s.hostel_id = p_hostel_id

  AND s.meal_date BETWEEN
    (NOW() AT TIME ZONE i.timezone)::DATE
        - (p_days - 1)
  AND
    (NOW() AT TIME ZONE i.timezone)::DATE;

END;
$$;


-- 6. Secure all RPC functions.

REVOKE ALL ON FUNCTION
    public.submit_hostel_meal_feedback(
    UUID, INTEGER, TEXT[], TEXT
    )
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.get_student_meal_history(INTEGER)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.get_hostel_feedback_summary(UUID, INTEGER)
    FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
public.submit_hostel_meal_feedback(
    UUID, INTEGER, TEXT[], TEXT
)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.get_student_meal_history(INTEGER)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.get_hostel_feedback_summary(UUID, INTEGER)
TO authenticated;

-- End of migration.