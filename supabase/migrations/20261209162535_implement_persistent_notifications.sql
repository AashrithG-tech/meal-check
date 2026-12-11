BEGIN;

-- =====================================================
-- 1. PERSISTENT NOTIFICATION STORAGE
-- =====================================================

CREATE TABLE public.notifications (

                                      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

                                      recipient_id UUID NOT NULL
                                          REFERENCES public.profiles(id)
                                              ON DELETE CASCADE,

                                      hostel_id UUID NOT NULL
                                          REFERENCES public.hostels(id)
                                              ON DELETE RESTRICT,

                                      session_id UUID
                                          REFERENCES public.hostel_meal_sessions(id)
                                              ON DELETE CASCADE,

                                      notification_type TEXT NOT NULL
                                          CHECK (
                                              notification_type IN (
                                                                    'declaration_reminder',
                                                                    'declaration_closed',
                                                                    'attendance_reminder',
                                                                    'feedback_reminder',
                                                                    'menu_announcement',
                                                                    'low_response_coverage',
                                                                    'preparation_summary',
                                                                    'waste_record_reminder',
                                                                    'system'
                                                  )
                                              ),

                                      title TEXT NOT NULL
                                          CHECK (
                                              char_length(trim(title)) BETWEEN 1 AND 150
                                              ),

                                      message TEXT NOT NULL
                                          CHECK (
                                              char_length(trim(message)) BETWEEN 1 AND 1000
                                              ),

                                      priority TEXT NOT NULL DEFAULT 'normal'
                                          CHECK (
                                              priority IN ('low', 'normal', 'high')
                                              ),

                                      deduplication_key TEXT NOT NULL
                                          CHECK (
                                              char_length(deduplication_key)
                                                  BETWEEN 1 AND 250
                                              ),

                                      read_at TIMESTAMPTZ,

                                      created_at TIMESTAMPTZ NOT NULL
                                          DEFAULT clock_timestamp(),

                                      CONSTRAINT unique_recipient_notification
                                          UNIQUE (recipient_id, deduplication_key)

);


-- =====================================================
-- 2. INDEXES
-- =====================================================

CREATE INDEX notifications_recipient_created_idx
    ON public.notifications (
                             recipient_id,
                             created_at DESC,
                             id DESC
        );

CREATE INDEX notifications_unread_idx
    ON public.notifications (
                             recipient_id,
                             created_at DESC
        )
    WHERE read_at IS NULL;


-- =====================================================
-- 3. SECURITY AND PRIVACY
-- =====================================================

ALTER TABLE public.notifications
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notifications
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.notifications
    TO authenticated;

CREATE POLICY read_own_notifications
ON public.notifications
FOR SELECT
               TO authenticated
               USING (
               recipient_id = auth.uid()
               AND public.can_access_hostel(hostel_id)
               );


-- =====================================================
-- 4. INTERNAL NOTIFICATION GENERATOR
-- =====================================================

CREATE FUNCTION public.create_notification(
    p_recipient_id UUID,
    p_hostel_id UUID,
    p_session_id UUID,
    p_type TEXT,
    p_title TEXT,
    p_message TEXT,
    p_deduplication_key TEXT,
    p_priority TEXT DEFAULT 'normal'
)
    RETURNS UUID
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_notification_id UUID;
BEGIN

    -- Recipient must belong to an active institution
    -- and have access to the target hostel.

    IF NOT EXISTS (

        SELECT 1
        FROM public.profiles p

        JOIN public.institutions i
            ON i.id = p.institution_id

        JOIN public.hostels h
            ON h.institution_id = i.id

        WHERE p.id = p_recipient_id
          AND h.id = p_hostel_id
          AND p.is_active = TRUE
          AND i.is_active = TRUE
          AND h.is_active = TRUE

          AND (
              p.role = 'admin'
              OR (
                  p.role = 'student'
                  AND p.hostel_id = h.id
              )
          )

    )
    THEN

        RAISE EXCEPTION
            'Invalid notification recipient'
            USING ERRCODE = '42501';

END IF;


    -- Session must belong to the specified hostel.

    IF p_session_id IS NOT NULL
       AND NOT EXISTS (

           SELECT 1
           FROM public.hostel_meal_sessions s
           WHERE s.id = p_session_id
             AND s.hostel_id = p_hostel_id

       )
    THEN

        RAISE EXCEPTION
            'Invalid notification meal session'
            USING ERRCODE = '22023';

END IF;


    -- Prevent duplicate reminders.

INSERT INTO public.notifications (

    recipient_id,
    hostel_id,
    session_id,
    notification_type,
    title,
    message,
    priority,
    deduplication_key

)
VALUES (

           p_recipient_id,
           p_hostel_id,
           p_session_id,
           p_type,
           trim(p_title),
           trim(p_message),
           p_priority,
           p_deduplication_key

       )
    ON CONFLICT (
        recipient_id,
        deduplication_key
    )
    DO NOTHING

    RETURNING id INTO v_notification_id;

RETURN v_notification_id;

END;
$$;


-- Internal function must never be callable directly
-- by normal student or administrator clients.

REVOKE ALL ON FUNCTION public.create_notification(
    UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT
    )
    FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 5. RETRIEVE PERSONAL NOTIFICATIONS
-- =====================================================

CREATE FUNCTION public.get_my_notifications(
    p_limit INTEGER DEFAULT 50,
    p_unread_only BOOLEAN DEFAULT FALSE
)
    RETURNS TABLE (

                      id UUID,
                      hostel_id UUID,
                      session_id UUID,
                      notification_type TEXT,
                      title TEXT,
                      message TEXT,
                      priority TEXT,
                      read_at TIMESTAMPTZ,
                      created_at TIMESTAMPTZ

                  )
    LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION
            'Authentication required'
            USING ERRCODE = '42501';

END IF;

    IF p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100
       OR p_unread_only IS NULL
    THEN

        RAISE EXCEPTION
            'Invalid notification parameters'
            USING ERRCODE = '22023';

END IF;

RETURN QUERY

SELECT
    n.id,
    n.hostel_id,
    n.session_id,
    n.notification_type,
    n.title,
    n.message,
    n.priority,
    n.read_at,
    n.created_at

FROM public.notifications n

WHERE n.recipient_id = auth.uid()

  AND public.can_access_hostel(n.hostel_id)

  AND (
    NOT p_unread_only
        OR n.read_at IS NULL
    )

ORDER BY
    n.created_at DESC,
    n.id DESC

    LIMIT p_limit;

END;
$$;


-- =====================================================
-- 6. UNREAD NOTIFICATION COUNT
-- =====================================================

CREATE FUNCTION public.get_unread_notification_count()
    RETURNS BIGINT
    LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_count BIGINT;
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION
            'Authentication required'
            USING ERRCODE = '42501';

END IF;

SELECT COUNT(*)
INTO v_count

FROM public.notifications n

WHERE n.recipient_id = auth.uid()
  AND n.read_at IS NULL
  AND public.can_access_hostel(n.hostel_id);

RETURN v_count;

END;
$$;


-- =====================================================
-- 7. MARK ONE NOTIFICATION AS READ
-- =====================================================

CREATE FUNCTION public.mark_notification_read(
    p_notification_id UUID
)
    RETURNS BOOLEAN
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION
            'Authentication required'
            USING ERRCODE = '42501';

END IF;

UPDATE public.notifications n

SET read_at = COALESCE(
        n.read_at,
        clock_timestamp()
              )

WHERE n.id = p_notification_id

  AND n.recipient_id = auth.uid()

  AND public.can_access_hostel(n.hostel_id);

RETURN FOUND;

END;
$$;


-- =====================================================
-- 8. MARK ALL NOTIFICATIONS AS READ
-- =====================================================

CREATE FUNCTION public.mark_all_notifications_read()
    RETURNS BIGINT
    LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
v_updated BIGINT;
BEGIN

    IF auth.uid() IS NULL
       OR public.current_institution_id() IS NULL
    THEN

        RAISE EXCEPTION
            'Authentication required'
            USING ERRCODE = '42501';

END IF;

UPDATE public.notifications n

SET read_at = clock_timestamp()

WHERE n.recipient_id = auth.uid()

  AND n.read_at IS NULL

  AND public.can_access_hostel(n.hostel_id);

GET DIAGNOSTICS v_updated = ROW_COUNT;

RETURN v_updated;

END;
$$;


-- =====================================================
-- 9. API PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
    public.get_my_notifications(INTEGER, BOOLEAN)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_my_notifications(INTEGER, BOOLEAN)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.get_unread_notification_count()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_unread_notification_count()
TO authenticated;


REVOKE ALL ON FUNCTION
    public.mark_notification_read(UUID)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.mark_notification_read(UUID)
TO authenticated;


REVOKE ALL ON FUNCTION
    public.mark_all_notifications_read()
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.mark_all_notifications_read()
TO authenticated;

COMMIT;