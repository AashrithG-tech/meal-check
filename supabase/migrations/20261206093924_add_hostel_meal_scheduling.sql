-- MealCheck: Hostel-Specific Meal Scheduling

-- 1. Create hostel-specific recurring schedules.

CREATE TABLE public.hostel_meal_schedules (
                                              hostel_id UUID NOT NULL
                                                  REFERENCES public.hostels(id)
                                                      ON DELETE RESTRICT,

                                              meal_id TEXT NOT NULL
                                                  CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),

                                              declaration_cutoff TIME NOT NULL,
                                              service_start TIME NOT NULL,
                                              service_end TIME NOT NULL,

                                              is_enabled BOOLEAN NOT NULL DEFAULT TRUE,

                                              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                                              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                              PRIMARY KEY (hostel_id, meal_id),

                                              CONSTRAINT valid_hostel_meal_schedule
                                                  CHECK (
                                                      declaration_cutoff < service_start
                                                          AND service_start < service_end
                                                      )
);


-- 2. Create daily meal sessions.
-- Preserve historical timings independently
-- of future schedule changes.

CREATE TABLE public.hostel_meal_sessions (
                                             id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                             hostel_id UUID NOT NULL
                                                 REFERENCES public.hostels(id)
                                                     ON DELETE RESTRICT,

                                             meal_id TEXT NOT NULL
                                                 CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),

                                             meal_date DATE NOT NULL,

                                             declaration_cutoff TIMESTAMPTZ NOT NULL,
                                             service_start TIMESTAMPTZ NOT NULL,
                                             service_end TIMESTAMPTZ NOT NULL,

                                             manual_phase TEXT NOT NULL DEFAULT 'open'
                                                 CHECK (manual_phase IN ('open', 'locked', 'closed')),

                                             updated_by UUID
                                                 REFERENCES public.profiles(id)
                                                                ON DELETE SET NULL,

                                             created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                                             updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                             UNIQUE (hostel_id, meal_id, meal_date),

                                             CONSTRAINT valid_hostel_meal_session
                                                 CHECK (
                                                     declaration_cutoff < service_start
                                                         AND service_start < service_end
                                                     )
);


-- 3. Create indexes.

CREATE INDEX hostel_meal_sessions_date_idx
    ON public.hostel_meal_sessions(hostel_id, meal_date);


-- 4. Enable Row Level Security.

ALTER TABLE public.hostel_meal_schedules
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.hostel_meal_sessions
    ENABLE ROW LEVEL SECURITY;


-- 5. Restrict direct permissions.

REVOKE ALL ON TABLE public.hostel_meal_schedules
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.hostel_meal_sessions
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.hostel_meal_schedules
    TO authenticated;

GRANT SELECT ON TABLE public.hostel_meal_sessions
    TO authenticated;


-- 6. Determine whether a user can access a hostel.

CREATE OR REPLACE FUNCTION public.can_access_hostel(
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
             JOIN public.hostels h
                  ON h.institution_id = p.institution_id
             JOIN public.institutions i
                  ON i.id = p.institution_id
    WHERE p.id = auth.uid()
      AND p.is_active = TRUE
      AND h.is_active = TRUE
      AND i.is_active = TRUE
      AND h.id = p_hostel_id
      AND (
        p.role = 'admin'
            OR (
            p.role = 'student'
                AND p.hostel_id = h.id
            )
        )
);
$$;


-- 7. Secure the helper function.

REVOKE ALL ON FUNCTION public.can_access_hostel(UUID)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.can_access_hostel(UUID)
TO authenticated;


-- 8. Create hostel-aware access policies.

CREATE POLICY "Read authorized hostel schedules"
ON public.hostel_meal_schedules
FOR SELECT
                                                                 TO authenticated
                                                                 USING (
                                                                 public.can_access_hostel(hostel_id)
                                                                 );

CREATE POLICY "Read authorized hostel sessions"
ON public.hostel_meal_sessions
FOR SELECT
               TO authenticated
               USING (
               public.can_access_hostel(hostel_id)
               );


-- 9. Initialize schedules for existing hostels.

INSERT INTO public.hostel_meal_schedules (
    hostel_id,
    meal_id,
    declaration_cutoff,
    service_start,
    service_end
)
SELECT
    h.id,
    s.meal_id,
    s.declaration_cutoff,
    s.service_start,
    s.service_end
FROM public.hostels h
         CROSS JOIN public.meal_schedules s
    ON CONFLICT (hostel_id, meal_id) DO NOTHING;


-- 10. Create the hostel schedule management RPC.

CREATE OR REPLACE FUNCTION public.update_hostel_meal_schedule(
    p_hostel_id UUID,
    p_meal_id TEXT,
    p_declaration_cutoff TIME,
    p_service_start TIME,
    p_service_end TIME
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized hostel access'
            USING ERRCODE = '42501';
END IF;

    IF p_meal_id IS NULL
       OR p_meal_id NOT IN ('breakfast', 'lunch', 'dinner')
    THEN
        RAISE EXCEPTION 'Invalid meal type';
END IF;

    IF p_declaration_cutoff IS NULL
       OR p_service_start IS NULL
       OR p_service_end IS NULL
       OR NOT (
           p_declaration_cutoff < p_service_start
           AND p_service_start < p_service_end
       )
    THEN
        RAISE EXCEPTION 'Invalid meal timings';
END IF;

INSERT INTO public.hostel_meal_schedules (
    hostel_id,
    meal_id,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES (
           p_hostel_id,
           p_meal_id,
           p_declaration_cutoff,
           p_service_start,
           p_service_end
       )
    ON CONFLICT (hostel_id, meal_id)
    DO UPDATE SET
    declaration_cutoff = EXCLUDED.declaration_cutoff,
               service_start = EXCLUDED.service_start,
               service_end = EXCLUDED.service_end,
               updated_at = NOW();

END;
$$;


-- 11. Secure the schedule management RPC.

REVOKE ALL ON FUNCTION public.update_hostel_meal_schedule(
    UUID, TEXT, TIME, TIME, TIME
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.update_hostel_meal_schedule(
    UUID, TEXT, TIME, TIME, TIME
)
TO authenticated;


-- 12. Disable access to globally shared legacy
-- schedules and phases.

REVOKE ALL ON TABLE public.meal_schedules
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON TABLE public.meal_phases
    FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.get_meal_schedule_state()
    FROM PUBLIC, anon, authenticated;

-- End of migration.