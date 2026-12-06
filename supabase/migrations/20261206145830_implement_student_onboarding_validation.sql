-- MealCheck: Student onboarding validation engine

BEGIN;

CREATE OR REPLACE FUNCTION public.validate_student_onboarding(
    p_name TEXT,
    p_registration_number TEXT,
    p_email TEXT,
    p_hostel_id UUID,
    p_room TEXT DEFAULT NULL,
    p_block TEXT DEFAULT NULL
)

RETURNS JSONB

LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''

AS $$
DECLARE

v_institution_id UUID;
    v_name TEXT;
    v_registration TEXT;
    v_email TEXT;
    v_room TEXT;
    v_block TEXT;

    v_errors JSONB := '[]'::JSONB;

BEGIN

    -- 1. Verify administrator permissions.

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION
            'Administrator access required'
            USING ERRCODE = '42501';
END IF;

    v_institution_id :=
        public.current_institution_id();


    -- 2. Normalize input.

    v_name := trim(COALESCE(p_name, ''));

    v_registration :=
        upper(trim(COALESCE(p_registration_number, '')));

    v_email :=
        lower(trim(COALESCE(p_email, '')));

    v_room :=
        NULLIF(trim(COALESCE(p_room, '')), '');

    v_block :=
        NULLIF(trim(COALESCE(p_block, '')), '');


    -- 3. Validate student name.

    IF char_length(v_name) NOT BETWEEN 1 AND 150 THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'name',
                'code', 'INVALID_NAME',
                'message', 'Student name must contain 1 to 150 characters'
            )
        );

END IF;


    -- 4. Validate registration number.

    IF char_length(v_registration)
        NOT BETWEEN 1 AND 50
    THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'registration_number',
                'code', 'INVALID_REGISTRATION',
                'message', 'Registration number must contain 1 to 50 characters'
            )
        );

END IF;


    -- 5. Validate email format.

    IF char_length(v_email) > 254
       OR v_email !~
          '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'email',
                'code', 'INVALID_EMAIL',
                'message', 'Enter a valid email address'
            )
        );

END IF;


    -- 6. Validate hostel assignment.

    IF p_hostel_id IS NULL
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'hostel_id',
                'code', 'INVALID_HOSTEL',
                'message', 'Select an authorized active hostel'
            )
        );

END IF;


    -- 7. Validate room and block.

    IF char_length(COALESCE(v_room, '')) > 50 THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'room',
                'code', 'INVALID_ROOM',
                'message', 'Room number is too long'
            )
        );

END IF;

    IF char_length(COALESCE(v_block, '')) > 100 THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'block',
                'code', 'INVALID_BLOCK',
                'message', 'Block name is too long'
            )
        );

END IF;


    -- 8. Check registration uniqueness.

    IF EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.institution_id = v_institution_id
          AND p.role = 'student'
          AND upper(trim(p.student_id)) = v_registration
    ) THEN

        v_errors := v_errors || jsonb_build_array(
            jsonb_build_object(
                'field', 'registration_number',
                'code', 'DUPLICATE_REGISTRATION',
                'message', 'Registration number already exists in this institution'
            )
        );

END IF;


    -- 9. Return structured validation result.

RETURN jsonb_build_object(

        'valid',
        jsonb_array_length(v_errors) = 0,

        'errors',
        v_errors,

        'normalized',
        jsonb_build_object(
                'name', v_name,
                'registration_number', v_registration,
                'email', v_email,
                'institution_id', v_institution_id,
                'hostel_id', p_hostel_id,
                'room', v_room,
                'block', v_block
        )

       );

END;
$$;


-- Restrict function execution.

REVOKE ALL ON FUNCTION
    public.validate_student_onboarding(
    TEXT, TEXT, TEXT, UUID, TEXT, TEXT
    )
    FROM PUBLIC, anon, authenticated;


GRANT EXECUTE ON FUNCTION
public.validate_student_onboarding(
        TEXT, TEXT, TEXT, UUID, TEXT, TEXT
    )
TO authenticated;


COMMIT;