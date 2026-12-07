-- MealCheck: Institution and Hostel Foundation

-- 1. Institutions

CREATE TABLE public.institutions (
                                     id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                                     name TEXT NOT NULL,
                                     slug TEXT NOT NULL UNIQUE,
                                     email TEXT,
                                     phone TEXT,
                                     address TEXT,
                                     timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
                                     is_active BOOLEAN NOT NULL DEFAULT TRUE,
                                     created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                                     updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                     CONSTRAINT institution_name_valid
                                         CHECK (char_length(trim(name)) > 0),

                                     CONSTRAINT institution_slug_valid
                                         CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
    );


-- 2. Hostels

CREATE TABLE public.hostels (
                                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                institution_id UUID NOT NULL
                                    REFERENCES public.institutions(id)
                                        ON DELETE RESTRICT,

                                name TEXT NOT NULL,
                                code TEXT NOT NULL,
                                capacity INTEGER NOT NULL DEFAULT 0,
                                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                CONSTRAINT hostel_capacity_valid
                                    CHECK (capacity >= 0),

                                CONSTRAINT hostel_name_valid
                                    CHECK (char_length(trim(name)) > 0),

                                CONSTRAINT hostel_code_unique
                                    UNIQUE (institution_id, code),

                                CONSTRAINT hostel_institution_identity
                                    UNIQUE (id, institution_id)
);


-- 3. Connect profiles to institutions and hostels

ALTER TABLE public.profiles
    ADD COLUMN institution_id UUID
        REFERENCES public.institutions(id)
            ON DELETE RESTRICT;

ALTER TABLE public.profiles
    ADD COLUMN hostel_id UUID;

ALTER TABLE public.profiles
    ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.profiles
    ADD COLUMN updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW();

ALTER TABLE public.profiles
    ADD CONSTRAINT profile_hostel_institution_fk
        FOREIGN KEY (hostel_id, institution_id)
            REFERENCES public.hostels(id, institution_id)
            ON DELETE RESTRICT;

ALTER TABLE public.profiles
    ADD CONSTRAINT profile_hostel_requires_institution
        CHECK (
            hostel_id IS NULL
                OR institution_id IS NOT NULL
            );


-- 4. Create indexes

CREATE INDEX hostels_institution_idx
    ON public.hostels(institution_id);

CREATE INDEX profiles_institution_idx
    ON public.profiles(institution_id);

CREATE INDEX profiles_hostel_idx
    ON public.profiles(hostel_id);

CREATE INDEX profiles_institution_role_idx
    ON public.profiles(institution_id, role);


-- 5. Enable Row Level Security

ALTER TABLE public.institutions
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.hostels
    ENABLE ROW LEVEL SECURITY;


-- 6. Restrict direct database permissions

REVOKE ALL ON TABLE public.institutions
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.hostels
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.institutions
    TO authenticated;

GRANT SELECT ON TABLE public.hostels
    TO authenticated;


-- 7. Current institution helper

CREATE OR REPLACE FUNCTION public.current_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT institution_id
FROM public.profiles
WHERE id = auth.uid()
  AND is_active = TRUE;
$$;


-- 8. Current hostel helper

CREATE OR REPLACE FUNCTION public.current_hostel_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
SELECT hostel_id
FROM public.profiles
WHERE id = auth.uid()
  AND is_active = TRUE;
$$;


-- 9. Secure helper functions

REVOKE ALL ON FUNCTION public.current_institution_id()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.current_hostel_id()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.current_institution_id()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_hostel_id()
TO authenticated;


-- 10. Institution access policy

CREATE POLICY "Users read their own institution"
ON public.institutions
FOR SELECT
                                                                                                                        TO authenticated
                                                                                                                        USING (
                                                                                                                        id = public.current_institution_id()
                                                                                                                        );


-- 11. Hostel access policy

CREATE POLICY "Users read their assigned hostel"
ON public.hostels
FOR SELECT
               TO authenticated
               USING (
               institution_id = public.current_institution_id()
               AND id = public.current_hostel_id()
               );


-- 12. Create our initial demonstration institution

INSERT INTO public.institutions (
    name,
    slug,
    address,
    timezone
)
VALUES (
           'Sir M. Visvesvaraya Institute of Technology',
           'sir-mvit',
           'Bengaluru, Karnataka, India',
           'Asia/Kolkata'
       )
    ON CONFLICT (slug) DO NOTHING;


-- 13. Create demonstration hostel

INSERT INTO public.hostels (
    institution_id,
    name,
    code,
    capacity
)
SELECT
    id,
    'Demo Hostel',
    'DEMO-01',
    0
FROM public.institutions
WHERE slug = 'sir-mvit'
    ON CONFLICT (institution_id, code) DO NOTHING;


-- End of migration.