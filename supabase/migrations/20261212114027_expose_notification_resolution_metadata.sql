BEGIN;

CREATE FUNCTION public.get_my_notifications_v2(
    p_limit INTEGER DEFAULT 50,
    p_filter TEXT DEFAULT 'all'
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
                      created_at TIMESTAMPTZ,
                      resolved_at TIMESTAMPTZ,
                      resolution_reason TEXT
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

        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';

END IF;

    IF p_limit IS NULL
       OR p_limit NOT BETWEEN 1 AND 100
       OR p_filter IS NULL
       OR p_filter NOT IN ('all', 'unread', 'resolved')
    THEN

        RAISE EXCEPTION 'Invalid notification parameters'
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
    n.created_at,
    n.resolved_at,
    n.resolution_reason

FROM public.notifications n

WHERE n.recipient_id = auth.uid()
  AND public.can_access_hostel(n.hostel_id)

  AND (
    p_filter = 'all'

        OR (
        p_filter = 'unread'
            AND n.read_at IS NULL
            AND n.resolved_at IS NULL
        )

        OR (
        p_filter = 'resolved'
            AND n.resolved_at IS NOT NULL
        )
    )

ORDER BY n.created_at DESC, n.id DESC

    LIMIT p_limit;

END;
$$;

REVOKE ALL ON FUNCTION
    public.get_my_notifications_v2(INTEGER, TEXT)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.get_my_notifications_v2(INTEGER, TEXT)
TO authenticated;

COMMIT;