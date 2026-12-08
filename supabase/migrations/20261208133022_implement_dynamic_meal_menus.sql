BEGIN;

-- Weekly meal menus configured independently for each hostel.
-- ISO weekdays: Monday = 1, Sunday = 7.

CREATE TABLE public.hostel_meal_menus (
                                          hostel_id UUID NOT NULL
                                              REFERENCES public.hostels(id)
                                                  ON DELETE CASCADE,

                                          day_of_week SMALLINT NOT NULL
                                              CHECK (day_of_week BETWEEN 1 AND 7),

                                          meal_id TEXT NOT NULL
                                              CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),

                                          title TEXT NOT NULL
                                              CHECK (char_length(trim(title)) BETWEEN 1 AND 150),

                                          items TEXT[] NOT NULL
        CHECK (cardinality(items) BETWEEN 1 AND 20),

                                          updated_by UUID
                                              REFERENCES public.profiles(id)
                                                             ON DELETE SET NULL,

                                          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

                                          PRIMARY KEY (hostel_id, day_of_week, meal_id)
);

ALTER TABLE public.hostel_meal_menus
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.hostel_meal_menus
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.hostel_meal_menus
    TO authenticated;

CREATE POLICY hostel_meal_menus_select
ON public.hostel_meal_menus
FOR SELECT
               TO authenticated
               USING (
               public.can_access_hostel(hostel_id)
               );

-- Preserve the menu served for each daily meal session.

ALTER TABLE public.hostel_meal_sessions
    ADD COLUMN menu_title TEXT,
    ADD COLUMN menu_items TEXT[],
    ADD COLUMN menu_captured_at TIMESTAMPTZ;

-- Capture the configured weekly menu when a new
-- daily meal session is generated.

CREATE OR REPLACE FUNCTION public.capture_session_menu()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_title TEXT;
    v_items TEXT[];
BEGIN

SELECT
    m.title,
    m.items
INTO
    v_title,
    v_items
FROM public.hostel_meal_menus m
WHERE m.hostel_id = NEW.hostel_id
  AND m.meal_id = NEW.meal_id
  AND m.day_of_week =
      EXTRACT(ISODOW FROM NEW.meal_date)::INTEGER;

NEW.menu_title := v_title;
    NEW.menu_items := v_items;
    NEW.menu_captured_at := clock_timestamp();

RETURN NEW;

END;
$$;

REVOKE ALL ON FUNCTION public.capture_session_menu()
    FROM PUBLIC, anon, authenticated;

CREATE TRIGGER capture_meal_session_menu
    BEFORE INSERT ON public.hostel_meal_sessions
    FOR EACH ROW
    EXECUTE FUNCTION public.capture_session_menu();

-- Administrator-only menu creation and updates.

CREATE OR REPLACE FUNCTION public.upsert_hostel_meal_menu(
    p_hostel_id UUID,
    p_day_of_week INTEGER,
    p_meal_id TEXT,
    p_title TEXT,
    p_items TEXT[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_title TEXT;
    v_items TEXT[];
BEGIN

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized menu management'
            USING ERRCODE = '42501';
END IF;

    IF p_day_of_week IS NULL
       OR p_day_of_week NOT BETWEEN 1 AND 7
    THEN
        RAISE EXCEPTION 'Invalid weekday'
            USING ERRCODE = '22023';
END IF;

    IF p_meal_id IS NULL
       OR p_meal_id NOT IN (
           'breakfast', 'lunch', 'dinner'
       )
    THEN
        RAISE EXCEPTION 'Invalid meal type'
            USING ERRCODE = '22023';
END IF;

    v_title := trim(p_title);

    IF v_title IS NULL
       OR char_length(v_title) NOT BETWEEN 1 AND 150
    THEN
        RAISE EXCEPTION 'Invalid menu title'
            USING ERRCODE = '22023';
END IF;

    IF p_items IS NULL
       OR cardinality(p_items) NOT BETWEEN 1 AND 20
       OR array_ndims(p_items) <> 1
    THEN
        RAISE EXCEPTION 'Provide between 1 and 20 menu items'
            USING ERRCODE = '22023';
END IF;

    IF EXISTS (
        SELECT 1
        FROM unnest(p_items) AS u(item)
        WHERE item IS NULL
           OR char_length(trim(item)) NOT BETWEEN 1 AND 100
    )
    THEN
        RAISE EXCEPTION 'Invalid menu item'
            USING ERRCODE = '22023';
END IF;

SELECT array_agg(trim(item) ORDER BY position)
INTO v_items
FROM unnest(p_items)
         WITH ORDINALITY AS u(item, position);

-- Coordinate menu edits with daily session generation.

PERFORM pg_advisory_xact_lock(
        hashtextextended(
            'mealcheck-schedule:' || p_hostel_id::TEXT,
            0
        )
    );

    -- Recheck authorization after obtaining the lock.

    IF NOT public.is_admin()
       OR NOT public.can_access_hostel(p_hostel_id)
    THEN
        RAISE EXCEPTION 'Unauthorized menu management'
            USING ERRCODE = '42501';
END IF;

INSERT INTO public.hostel_meal_menus (
    hostel_id,
    day_of_week,
    meal_id,
    title,
    items,
    updated_by
)
VALUES (
           p_hostel_id,
           p_day_of_week,
           p_meal_id,
           v_title,
           v_items,
           auth.uid()
       )
    ON CONFLICT (
        hostel_id,
        day_of_week,
        meal_id
    )
    DO UPDATE SET
    title = EXCLUDED.title,
               items = EXCLUDED.items,
               updated_by = EXCLUDED.updated_by,
               updated_at = clock_timestamp();

END;
$$;

REVOKE ALL ON FUNCTION public.upsert_hostel_meal_menu(
    UUID, INTEGER, TEXT, TEXT, TEXT[]
    )
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.upsert_hostel_meal_menu(
    UUID, INTEGER, TEXT, TEXT, TEXT[]
)
TO authenticated;

COMMIT;