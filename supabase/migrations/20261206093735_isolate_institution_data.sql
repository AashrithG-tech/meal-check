-- MealCheck: Institution-Level Data Isolation

-- 1. Secure administrator identification.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
             JOIN public.institutions i
                  ON i.id = p.institution_id
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND p.is_active = TRUE
      AND i.is_active = TRUE
);
$$;


-- 2. Check whether the current administrator
-- can manage a particular student.

CREATE OR REPLACE FUNCTION public.can_manage_student(
    p_student_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT EXISTS (
    SELECT 1
    FROM public.profiles administrator
             JOIN public.profiles student
                  ON student.institution_id =
                     administrator.institution_id
             JOIN public.institutions institution
                  ON institution.id =
                     administrator.institution_id
    WHERE administrator.id = auth.uid()
      AND administrator.role = 'admin'
      AND administrator.is_active = TRUE
      AND institution.is_active = TRUE
      AND student.id = p_student_id
      AND student.role = 'student'
);
$$;


-- 3. Secure function permissions.

REVOKE ALL ON FUNCTION public.is_admin()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.can_manage_student(UUID)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_admin()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.can_manage_student(UUID)
TO authenticated;


-- 4. Remove existing policies from the tables
-- that contain student-specific information.
-- Recreate them with institution-aware access.

DO $$
DECLARE
policy_record RECORD;
BEGIN
FOR policy_record IN
SELECT tablename, policyname
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
                    'profiles',
                    'meal_responses',
                    'meal_feedback'
    )
    LOOP
        EXECUTE format(
            'DROP POLICY %I ON public.%I',
            policy_record.policyname,
            policy_record.tablename
        );
END LOOP;
END;
$$;


-- 5. Profile visibility.

CREATE POLICY "Read own profile or managed students"
ON public.profiles
FOR SELECT
               TO authenticated
               USING (
               id = auth.uid()
               OR public.can_manage_student(id)
               );


-- 6. Meal response visibility.

CREATE POLICY "Read own or managed meal responses"
ON public.meal_responses
FOR SELECT
               TO authenticated
               USING (
               (
               student_id = auth.uid()
               AND public.current_institution_id() IS NOT NULL
               )
               OR public.can_manage_student(student_id)
               );


-- 7. Meal feedback visibility.

CREATE POLICY "Read own or managed feedback"
ON public.meal_feedback
FOR SELECT
               TO authenticated
               USING (
               (
               student_id = auth.uid()
               AND public.current_institution_id() IS NOT NULL
               )
               OR public.can_manage_student(student_id)
               );


-- 8. Preserve authorized feedback submission.

CREATE POLICY "Students submit eligible feedback"
ON public.meal_feedback
FOR INSERT
TO authenticated
WITH CHECK (
    student_id = auth.uid()

    AND EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.institutions i
            ON i.id = p.institution_id
        WHERE p.id = auth.uid()
          AND p.role = 'student'
          AND p.is_active = TRUE
          AND i.is_active = TRUE
    )

    AND meal_date =
        (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE

    AND EXISTS (
        SELECT 1
        FROM public.meal_responses r
        WHERE r.student_id = auth.uid()
          AND r.meal_id = meal_feedback.meal_id
          AND r.meal_date = meal_feedback.meal_date
          AND r.status = 'eating'
          AND r.checked_in = TRUE
    )
);


-- 9. Institution administrators can view
-- all hostels within their own institution.

DROP POLICY "Users read their assigned hostel"
ON public.hostels;

CREATE POLICY "Read assigned or managed hostels"
ON public.hostels
FOR SELECT
                           TO authenticated
                           USING (
                           institution_id = public.current_institution_id()
                           AND (
                           id = public.current_hostel_id()
                           OR public.is_admin()
                           )
                           );


-- 10. Temporarily disable legacy meal mutation RPCs.
-- These functions still operate on globally shared
-- schedules and phases and must be redesigned
-- before multi-institution use.

REVOKE EXECUTE ON FUNCTION public.declare_meal(TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.check_in_meal(TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.set_meal_phase(TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.reset_demo_meals()
    FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.update_meal_schedule(
    TEXT, TIME, TIME, TIME
    )
    FROM PUBLIC, anon, authenticated;

-- End of migration.