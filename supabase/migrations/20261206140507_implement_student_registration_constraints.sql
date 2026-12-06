-- MealCheck: Institution-scoped student registration
-- Phase 14: Student onboarding

BEGIN;


-- =====================================================
-- 1. VALIDATE EXISTING REGISTRATION NUMBERS
-- =====================================================

DO $$
BEGIN

    IF EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE role = 'student'
          AND institution_id IS NOT NULL
          AND student_id IS NOT NULL
        GROUP BY
            institution_id,
            upper(trim(student_id))
        HAVING COUNT(*) > 1
    ) THEN

        RAISE EXCEPTION
            'Duplicate institution registration numbers detected';

END IF;

END;
$$;


-- =====================================================
-- 2. REMOVE GLOBAL REGISTRATION NUMBER UNIQUENESS
-- =====================================================

DO $$
DECLARE
v_constraint RECORD;
BEGIN

FOR v_constraint IN

SELECT c.conname
FROM pg_catalog.pg_constraint c
         JOIN pg_catalog.pg_attribute a
              ON a.attrelid = c.conrelid
                  AND a.attnum = c.conkey[1]
WHERE c.conrelid =
      'public.profiles'::regclass
          AND c.contype = 'u'
          AND cardinality(c.conkey) = 1
          AND a.attname = 'student_id'

    LOOP

        EXECUTE format(
            'ALTER TABLE public.profiles DROP CONSTRAINT %I',
            v_constraint.conname
        );

RAISE NOTICE
            'Removed global constraint: %',
            v_constraint.conname;

END LOOP;

END;
$$;


-- =====================================================
-- 3. CREATE INSTITUTION-SCOPED UNIQUE INDEX
-- =====================================================

CREATE UNIQUE INDEX profiles_institution_registration_uidx
    ON public.profiles (
                        institution_id,
                        upper(trim(student_id))
        )
    WHERE role = 'student'
  AND institution_id IS NOT NULL
  AND student_id IS NOT NULL;


-- =====================================================
-- 4. NORMALIZE REGISTRATION NUMBERS
-- =====================================================

CREATE OR REPLACE FUNCTION
    public.normalize_student_registration()

RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''

AS $$
BEGIN

    IF NEW.role = 'student'
       AND NEW.student_id IS NOT NULL
    THEN

        NEW.student_id :=
            upper(trim(NEW.student_id));

        IF char_length(NEW.student_id)
            NOT BETWEEN 1 AND 50
        THEN

            RAISE EXCEPTION
                'Invalid student registration number';

END IF;

END IF;

RETURN NEW;

END;
$$;


REVOKE ALL ON FUNCTION
    public.normalize_student_registration()
    FROM PUBLIC, anon, authenticated;


CREATE TRIGGER normalize_student_registration_trigger

    BEFORE INSERT OR UPDATE OF student_id, role
                     ON public.profiles

                         FOR EACH ROW

                         EXECUTE FUNCTION
                         public.normalize_student_registration();


COMMIT;