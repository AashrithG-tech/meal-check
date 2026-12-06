-- MealCheck: Atomic student account provisioning

BEGIN;

CREATE OR REPLACE FUNCTION
    public.provision_student_profile()

RETURNS TRIGGER

LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''

AS $$
DECLARE

v_metadata JSONB;

    v_admin_id UUID;
    v_institution_id UUID;
    v_hostel_id UUID;

    v_name TEXT;
    v_registration TEXT;
    v_room TEXT;
    v_block TEXT;

BEGIN

    -- Only process trusted server-created accounts.

    v_metadata :=
        NEW.raw_app_meta_data -> 'mealcheck_provisioning';

    IF v_metadata IS NULL THEN
        RETURN NEW;
END IF;


    -- Extract trusted provisioning information.

    v_admin_id :=
        (v_metadata ->> 'admin_id')::UUID;

    v_institution_id :=
        (v_metadata ->> 'institution_id')::UUID;

    v_hostel_id :=
        (v_metadata ->> 'hostel_id')::UUID;

    v_name :=
        trim(COALESCE(v_metadata ->> 'name', ''));

    v_registration :=
        upper(trim(COALESCE(
            v_metadata ->> 'registration_number',
            ''
        )));

    v_room :=
        NULLIF(trim(v_metadata ->> 'room'), '');

    v_block :=
        NULLIF(trim(v_metadata ->> 'block'), '');


    -- Revalidate administrator authorization.

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p

        JOIN public.institutions i
          ON i.id = p.institution_id

        WHERE p.id = v_admin_id
          AND p.role = 'admin'
          AND p.is_active = TRUE
          AND i.is_active = TRUE
          AND p.institution_id = v_institution_id
    ) THEN

        RAISE EXCEPTION
            'Invalid provisioning administrator'
            USING ERRCODE = '42501';

END IF;


    -- Verify hostel belongs to the institution.

    IF NOT EXISTS (
        SELECT 1
        FROM public.hostels h

        WHERE h.id = v_hostel_id
          AND h.institution_id = v_institution_id
          AND h.is_active = TRUE
    ) THEN

        RAISE EXCEPTION
            'Invalid provisioning hostel'
            USING ERRCODE = '42501';

END IF;


    -- Validate profile information.

    IF char_length(v_name)
        NOT BETWEEN 1 AND 150
    THEN
        RAISE EXCEPTION 'Invalid student name';
END IF;

    IF char_length(v_registration)
        NOT BETWEEN 1 AND 50
    THEN
        RAISE EXCEPTION
            'Invalid student registration number';
END IF;

    IF char_length(COALESCE(v_room, '')) > 50 THEN
        RAISE EXCEPTION 'Invalid room number';
END IF;

    IF char_length(COALESCE(v_block, '')) > 100 THEN
        RAISE EXCEPTION 'Invalid block name';
END IF;


    -- Create the student profile atomically.

INSERT INTO public.profiles (
    id,
    name,
    student_id,
    role,
    institution_id,
    hostel_id,
    room,
    block,
    is_active
)
VALUES (
           NEW.id,
           v_name,
           v_registration,
           'student',
           v_institution_id,
           v_hostel_id,
           v_room,
           v_block,
           TRUE
       );


RETURN NEW;

END;
$$;


-- Prevent direct execution.

REVOKE ALL ON FUNCTION
    public.provision_student_profile()
    FROM PUBLIC, anon, authenticated;


-- Execute automatically after Auth user creation.

CREATE TRIGGER provision_mealcheck_student_profile

    AFTER INSERT ON auth.users

    FOR EACH ROW

    EXECUTE FUNCTION
        public.provision_student_profile();


COMMIT;