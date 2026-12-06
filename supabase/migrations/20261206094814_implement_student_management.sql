-- MealCheck: Student Management Engine

-- 1. Retrieve students belonging to the
-- administrator's institution.

CREATE OR REPLACE FUNCTION public.get_managed_students(
    p_hostel_id UUID DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    name TEXT,
    student_id TEXT,
    institution_id UUID,
    hostel_id UUID,
    hostel_name TEXT,
    room TEXT,
    block TEXT,
    is_active BOOLEAN,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
END IF;

    IF p_hostel_id IS NOT NULL
       AND NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

RETURN QUERY
SELECT
    p.id,
    p.name,
    p.student_id,
    p.institution_id,
    p.hostel_id,
    h.name,
    p.room,
    p.block,
    p.is_active,
    p.created_at
FROM public.profiles p
         LEFT JOIN public.hostels h
                   ON h.id = p.hostel_id
WHERE p.role = 'student'
  AND p.institution_id =
      public.current_institution_id()
  AND (
    p_hostel_id IS NULL
        OR p.hostel_id = p_hostel_id
    )
ORDER BY p.name, p.id;

END;
$$;


-- 2. Update student details.
-- Institution and hostel transfers are deliberately
-- excluded until historical membership is implemented.

CREATE OR REPLACE FUNCTION public.update_managed_student(
    p_student_id UUID,
    p_name TEXT,
    p_registration_number TEXT,
    p_room TEXT,
    p_block TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.can_manage_student(p_student_id) THEN
        RAISE EXCEPTION 'Unauthorized student access'
            USING ERRCODE = '42501';
END IF;

    IF p_name IS NULL
       OR char_length(trim(p_name)) NOT BETWEEN 1 AND 150
    THEN
        RAISE EXCEPTION 'Invalid student name';
END IF;

    IF p_registration_number IS NULL
       OR char_length(trim(p_registration_number))
          NOT BETWEEN 1 AND 50
    THEN
        RAISE EXCEPTION 'Invalid registration number';
END IF;

    IF char_length(COALESCE(p_room, '')) > 50
       OR char_length(COALESCE(p_block, '')) > 100
    THEN
        RAISE EXCEPTION 'Invalid room or block';
END IF;

UPDATE public.profiles p
SET
    name = trim(p_name),
    student_id = upper(trim(p_registration_number)),
    room = NULLIF(trim(p_room), ''),
    block = NULLIF(trim(p_block), ''),
    updated_at = clock_timestamp()
WHERE p.id = p_student_id
  AND p.role = 'student'
  AND p.institution_id =
      public.current_institution_id();

IF NOT FOUND THEN
        RAISE EXCEPTION 'Student not found';
END IF;

END;
$$;


-- 3. Activate or deactivate students.
-- Never delete historical meal records.

CREATE OR REPLACE FUNCTION public.set_student_active(
    p_student_id UUID,
    p_is_active BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.can_manage_student(p_student_id) THEN
        RAISE EXCEPTION 'Unauthorized student access'
            USING ERRCODE = '42501';
END IF;

    IF p_is_active IS NULL THEN
        RAISE EXCEPTION 'Invalid account status';
END IF;

UPDATE public.profiles p
SET
    is_active = p_is_active,
    updated_at = clock_timestamp()
WHERE p.id = p_student_id
  AND p.role = 'student'
  AND p.institution_id =
      public.current_institution_id();

IF NOT FOUND THEN
        RAISE EXCEPTION 'Student not found';
END IF;

END;
$$;


-- 4. Real student population statistics.

CREATE OR REPLACE FUNCTION public.get_student_statistics(
    p_hostel_id UUID DEFAULT NULL
)
RETURNS TABLE (
    total_students BIGINT,
    active_students BIGINT,
    inactive_students BIGINT,
    assigned_students BIGINT,
    unassigned_students BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Administrator access required'
            USING ERRCODE = '42501';
END IF;

    IF p_hostel_id IS NOT NULL
       AND NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

RETURN QUERY
SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE p.is_active = TRUE),
    COUNT(*) FILTER (WHERE p.is_active = FALSE),
    COUNT(*) FILTER (WHERE p.hostel_id IS NOT NULL),
    COUNT(*) FILTER (WHERE p.hostel_id IS NULL)
FROM public.profiles p
WHERE p.role = 'student'
  AND p.institution_id =
      public.current_institution_id()
  AND (
    p_hostel_id IS NULL
        OR p.hostel_id = p_hostel_id
    );

END;
$$;


-- 5. Secure all student management functions.

REVOKE ALL ON FUNCTION
    public.get_managed_students(UUID)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.update_managed_student(
    UUID, TEXT, TEXT, TEXT, TEXT
    )
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.set_student_active(UUID, BOOLEAN)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.get_student_statistics(UUID)
    FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
public.get_managed_students(UUID)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.update_managed_student(
    UUID, TEXT, TEXT, TEXT, TEXT
)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.set_student_active(UUID, BOOLEAN)
TO authenticated;

GRANT EXECUTE ON FUNCTION
public.get_student_statistics(UUID)
TO authenticated;

-- End of migration.