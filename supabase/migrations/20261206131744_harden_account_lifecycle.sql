-- MealCheck: Account Lifecycle Security

BEGIN;

-- 1. Validate active institution membership.

CREATE OR REPLACE FUNCTION public.current_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT p.institution_id
FROM public.profiles p
         JOIN public.institutions i
              ON i.id = p.institution_id
WHERE p.id = auth.uid()
  AND p.is_active = TRUE
  AND i.is_active = TRUE;
$$;


-- 2. Validate active hostel membership.

CREATE OR REPLACE FUNCTION public.current_hostel_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT p.hostel_id
FROM public.profiles p
         JOIN public.institutions i
              ON i.id = p.institution_id
         JOIN public.hostels h
              ON h.id = p.hostel_id
                  AND h.institution_id = p.institution_id
WHERE p.id = auth.uid()
  AND p.is_active = TRUE
  AND i.is_active = TRUE
  AND h.is_active = TRUE;
$$;


-- 3. Secure membership helper functions.

REVOKE ALL ON FUNCTION public.current_institution_id()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.current_hostel_id()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.current_institution_id()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_hostel_id()
TO authenticated;


-- 4. Strengthen student activation and deactivation.

CREATE OR REPLACE FUNCTION public.set_student_active(
    p_student_id UUID,
    p_is_active BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_institution_id UUID;
    v_student public.profiles%ROWTYPE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Invalid account status';
END IF;

    v_institution_id := public.current_institution_id();

SELECT p.*
INTO v_student
FROM public.profiles p
WHERE p.id = p_student_id
  AND p.role = 'student'
  AND p.institution_id = v_institution_id
    FOR UPDATE;

IF NOT FOUND THEN
        RAISE EXCEPTION 'Unauthorized student access'
            USING ERRCODE = '42501';
END IF;

    IF NOT public.can_manage_student(p_student_id) THEN
        RAISE EXCEPTION 'Unauthorized student access'
            USING ERRCODE = '42501';
END IF;

    -- Prevent activation in an inactive hostel.

    IF p_is_active = TRUE
       AND v_student.hostel_id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM public.hostels h
           WHERE h.id = v_student.hostel_id
             AND h.institution_id = v_institution_id
             AND h.is_active = TRUE
       )
    THEN
        RAISE EXCEPTION
            'Cannot activate student in an inactive hostel';
END IF;

    -- Avoid unnecessary updates.

    IF v_student.is_active = p_is_active THEN
        RETURN;
END IF;

UPDATE public.profiles
SET
    is_active = p_is_active,
    updated_at = clock_timestamp()
WHERE id = p_student_id;

-- Historical rosters, responses and feedback
-- are deliberately preserved.
END;
$$;

REVOKE ALL ON FUNCTION
    public.set_student_active(UUID, BOOLEAN)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.set_student_active(UUID, BOOLEAN)
TO authenticated;

COMMIT;