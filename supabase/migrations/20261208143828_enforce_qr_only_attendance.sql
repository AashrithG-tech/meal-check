BEGIN;

-- Prevent direct self-service attendance submissions.

REVOKE EXECUTE
    ON FUNCTION public.check_in_hostel_meal(UUID)
    FROM PUBLIC, anon, authenticated;

-- Ensure the secure QR endpoint remains accessible
-- to authenticated users only.

REVOKE ALL
    ON FUNCTION public.check_in_with_qr(UUID, TEXT)
    FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.check_in_with_qr(UUID, TEXT)
TO authenticated;

COMMIT;