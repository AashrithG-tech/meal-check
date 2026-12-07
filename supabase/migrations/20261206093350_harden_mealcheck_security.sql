-- MealCheck Security Hardening
-- Restrict direct database access.
-- Meal operations must use validated RPC functions.

-- 1. Secure the public schema.

REVOKE CREATE ON SCHEMA public
    FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public
TO authenticated;


-- 2. Secure student and administrator profiles.

REVOKE ALL PRIVILEGES ON TABLE public.profiles
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.profiles
    TO authenticated;


-- 3. Secure meal declarations and attendance.

REVOKE ALL PRIVILEGES ON TABLE public.meal_responses
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.meal_responses
    TO authenticated;


-- 4. Secure meal phases.

REVOKE ALL PRIVILEGES ON TABLE public.meal_phases
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.meal_phases
    TO authenticated;


-- 5. Secure meal schedules.

REVOKE ALL PRIVILEGES ON TABLE public.meal_schedules
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.meal_schedules
    TO authenticated;


-- 6. Secure meal feedback.
-- Preserve the existing feedback submission flow.

REVOKE ALL PRIVILEGES ON TABLE public.meal_feedback
    FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON TABLE public.meal_feedback
    TO authenticated;


-- 7. Remove unsafe default table permissions.

ALTER DEFAULT PRIVILEGES
FOR ROLE postgres IN SCHEMA public
REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES
FOR ROLE postgres
REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

ALTER DEFAULT PRIVILEGES
FOR ROLE postgres IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;


-- 8. Ensure row-level security remains enabled.

ALTER TABLE public.profiles
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_responses
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_phases
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_schedules
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_feedback
    ENABLE ROW LEVEL SECURITY;


-- 9. Restrict existing database functions.

REVOKE ALL ON FUNCTION public.is_admin()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.declare_meal(TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.check_in_meal(TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.set_meal_phase(TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.reset_demo_meals()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_meal_schedule_state()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_meal_schedule(
    TEXT,
    TIME,
    TIME,
    TIME
    )
    FROM PUBLIC, anon, authenticated;


-- 10. Allow authenticated users to access validated RPCs.
-- Individual functions enforce student/admin authorization.

GRANT EXECUTE ON FUNCTION public.is_admin()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.declare_meal(TEXT, TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.check_in_meal(TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.set_meal_phase(TEXT, TEXT)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.reset_demo_meals()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_meal_schedule_state()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_meal_schedule(
    TEXT,
    TIME,
    TIME,
    TIME
)
TO authenticated;


-- 11. Initialize default meal schedules.

INSERT INTO public.meal_schedules (
    meal_id,
    declaration_cutoff,
    service_start,
    service_end
)
VALUES
    ('breakfast', '06:30', '07:30', '09:30'),
    ('lunch', '11:30', '12:30', '14:30'),
    ('dinner', '18:30', '19:30', '21:30')
    ON CONFLICT (meal_id) DO NOTHING;


-- End of security migration.