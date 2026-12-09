\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN

    IF has_function_privilege(
        'authenticated',
        'public.check_in_hostel_meal(uuid)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION
            'Authenticated users can bypass QR';
END IF;

    RAISE NOTICE
        'PASS: Authenticated legacy bypass blocked';

    IF has_function_privilege(
        'anon',
        'public.check_in_hostel_meal(uuid)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION
            'Anonymous users can bypass QR';
END IF;

    RAISE NOTICE
        'PASS: Anonymous legacy bypass blocked';

    IF has_function_privilege(
        'anon',
        'public.check_in_with_qr(uuid,text)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION
            'Anonymous QR attendance allowed';
END IF;

    RAISE NOTICE
        'PASS: Anonymous QR attendance blocked';

    IF NOT has_function_privilege(
        'authenticated',
        'public.check_in_with_qr(uuid,text)',
        'EXECUTE'
    )
    THEN
        RAISE EXCEPTION
            'Authenticated QR endpoint unavailable';
END IF;

    RAISE NOTICE
        'PASS: Authenticated QR endpoint available';

END;
$$;

SET LOCAL ROLE authenticated;

DO $$
BEGIN

BEGIN

        PERFORM public.check_in_hostel_meal(
            '00000000-0000-4000-8000-000000000001'
        );

        RAISE EXCEPTION
            'Direct attendance API remains accessible';

EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE
                'PASS: Direct attendance RPC rejected';
END;

END;
$$;

RESET ROLE;

ROLLBACK;

\echo 1..1
\echo ok 1 - mandatory QR enforcement verified