


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."check_in_meal"("p_meal_id" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_student_id UUID;
    v_today DATE;
    v_attendance_open BOOLEAN;
BEGIN
    v_student_id := auth.uid();

    v_today :=
        (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_student_id
        AND role = 'student'
    ) THEN
        RAISE EXCEPTION
            'Only students can check in';
    END IF;

    IF p_meal_id IS NULL OR p_meal_id NOT IN (
        'breakfast',
        'lunch',
        'dinner'
    ) THEN
        RAISE EXCEPTION 'Invalid meal ID';
    END IF;

    INSERT INTO public.meal_phases (
        meal_id,
        meal_date,
        phase
    )
    VALUES (
        p_meal_id,
        v_today,
        'open'
    )
    ON CONFLICT (meal_id, meal_date)
    DO NOTHING;

    PERFORM meal_id
    FROM public.meal_phases
    WHERE meal_id = p_meal_id
    AND meal_date = v_today
    FOR UPDATE;

    -- Verify the actual attendance window

    SELECT s.attendance_open
    INTO v_attendance_open
    FROM public.get_meal_schedule_state() s
    WHERE s.meal_id = p_meal_id
    AND s.meal_date = v_today;

    IF v_attendance_open IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION
            'Attendance is currently unavailable';
    END IF;

    -- Record eligible attendance

    UPDATE public.meal_responses
    SET
        checked_in = TRUE,
        updated_at = NOW()
    WHERE student_id = v_student_id
    AND meal_id = p_meal_id
    AND meal_date = v_today
    AND status = 'eating'
    AND checked_in = FALSE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'No eligible meal or attendance already recorded';
    END IF;

END;
$$;


ALTER FUNCTION "public"."check_in_meal"("p_meal_id" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."declare_meal"("p_meal_id" "text", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_student_id UUID;
    v_today DATE;
    v_phase TEXT;
BEGIN
    v_student_id := auth.uid();

    v_today :=
        (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_student_id
        AND role = 'student'
    ) THEN
        RAISE EXCEPTION
            'Only students can declare meals';
    END IF;

    IF p_meal_id IS NULL OR p_meal_id NOT IN (
        'breakfast',
        'lunch',
        'dinner'
    ) THEN
        RAISE EXCEPTION 'Invalid meal ID';
    END IF;

    IF p_status IS NULL OR p_status NOT IN (
        'eating',
        'skipping',
        'pending'
    ) THEN
        RAISE EXCEPTION 'Invalid meal status';
    END IF;

    -- Ensure a phase record exists

    INSERT INTO public.meal_phases (
        meal_id,
        meal_date,
        phase
    )
    VALUES (
        p_meal_id,
        v_today,
        'open'
    )
    ON CONFLICT (meal_id, meal_date)
    DO NOTHING;

    -- Prevent concurrent phase changes

    PERFORM meal_id
    FROM public.meal_phases
    WHERE meal_id = p_meal_id
    AND meal_date = v_today
    FOR UPDATE;

    -- Check the automatic scheduling engine

    SELECT s.phase
    INTO v_phase
    FROM public.get_meal_schedule_state() s
    WHERE s.meal_id = p_meal_id
    AND s.meal_date = v_today;

    IF v_phase IS DISTINCT FROM 'open' THEN
        RAISE EXCEPTION
            'Meal declaration deadline has passed or responses are locked';
    END IF;

    -- Save the student's declaration

    INSERT INTO public.meal_responses (
        student_id,
        meal_id,
        meal_date,
        status,
        checked_in,
        updated_at
    )
    VALUES (
        v_student_id,
        p_meal_id,
        v_today,
        p_status,
        FALSE,
        NOW()
    )
    ON CONFLICT (
        student_id,
        meal_id,
        meal_date
    )
    DO UPDATE SET
        status = EXCLUDED.status,
        updated_at = NOW()
    WHERE public.meal_responses.checked_in = FALSE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Cannot modify a meal after check-in';
    END IF;

END;
$$;


ALTER FUNCTION "public"."declare_meal"("p_meal_id" "text", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_meal_schedule_state"() RETURNS TABLE("meal_id" "text", "meal_date" "date", "phase" "text", "attendance_open" boolean, "declaration_cutoff" time without time zone, "service_start" time without time zone, "service_end" time without time zone, "server_time" timestamp with time zone)
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
    WITH current_clock AS (
        SELECT
            NOW() AS current_timestamp,
            NOW() AT TIME ZONE
                'Asia/Kolkata' AS local_timestamp
    ),
    schedule_state AS (
        SELECT
            s.meal_id,
            c.local_timestamp::DATE AS meal_date,

            CASE
                WHEN c.local_timestamp::TIME
                    >= s.service_end
                    THEN 'closed'

                WHEN c.local_timestamp::TIME
                    >= s.declaration_cutoff
                    THEN 'locked'

                ELSE 'open'
            END AS automatic_phase,

            (
                c.local_timestamp::TIME
                    >= s.service_start
                AND c.local_timestamp::TIME
                    < s.service_end
            ) AS within_service,

            s.declaration_cutoff,
            s.service_start,
            s.service_end,

            c.current_timestamp AS server_time,

            mp.phase AS manual_phase,

            mp.updated_by

        FROM public.meal_schedules s

        CROSS JOIN current_clock c

        LEFT JOIN public.meal_phases mp
            ON mp.meal_id = s.meal_id
            AND mp.meal_date =
                c.local_timestamp::DATE
    )
    SELECT
        ss.meal_id,
        ss.meal_date,

        CASE
            WHEN ss.automatic_phase = 'closed'
                THEN 'closed'

            WHEN ss.updated_by IS NOT NULL
                AND ss.manual_phase = 'closed'
                THEN 'closed'

            WHEN ss.automatic_phase = 'locked'
                THEN 'locked'

            WHEN ss.updated_by IS NOT NULL
                AND ss.manual_phase = 'locked'
                THEN 'locked'

            ELSE 'open'
        END AS phase,

        (
            ss.within_service
            AND NOT (
                ss.updated_by IS NOT NULL
                AND COALESCE(
                    ss.manual_phase = 'closed',
                    FALSE
                )
            )
        ) AS attendance_open,

        ss.declaration_cutoff,
        ss.service_start,
        ss.service_end,
        ss.server_time

    FROM schedule_state ss

    ORDER BY ss.service_start;
$$;


ALTER FUNCTION "public"."get_meal_schedule_state"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
        AND role = 'admin'
    );
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_demo_meals"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id UUID;
    v_student_id UUID;
    v_today DATE;
BEGIN
    v_admin_id := auth.uid();

    v_today :=
        (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

    -- 1. Verify authentication

    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- 2. Verify administrator role

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_admin_id
        AND role = 'admin'
    ) THEN
        RAISE EXCEPTION
            'Only administrators can reset demo data';
    END IF;

    -- 3. Find our designated demo student

    SELECT id
    INTO v_student_id
    FROM public.profiles
    WHERE student_id = 'MC-2024-098'
    AND role = 'student';

    IF v_student_id IS NULL THEN
        RAISE EXCEPTION 'Demo student not found';
    END IF;

    -- 4. Lock the meal phases in a consistent order

    INSERT INTO public.meal_phases (
        meal_id,
        meal_date,
        phase
    )
    SELECT
        meal_id,
        v_today,
        'open'
    FROM (
        VALUES
            ('breakfast'),
            ('dinner'),
            ('lunch')
    ) AS demo_meals(meal_id)
    ORDER BY meal_id
    ON CONFLICT (meal_id, meal_date)
    DO NOTHING;

    PERFORM meal_id
    FROM public.meal_phases
    WHERE meal_date = v_today
    ORDER BY meal_id
    FOR UPDATE;

    -- 5. Prevent resetting shared service controls
    -- when other students have meal records today

    IF EXISTS (
        SELECT 1
        FROM public.meal_responses
        WHERE meal_date = v_today
        AND student_id <> v_student_id
    ) THEN
        RAISE EXCEPTION
            'Reset unavailable: other students have meal records';
    END IF;

    -- 6. Delete today's demo responses
    -- Associated feedback is deleted by cascade

    DELETE FROM public.meal_responses
    WHERE student_id = v_student_id
    AND meal_date = v_today;

    -- 7. Reset today's meal phases

    DELETE FROM public.meal_phases
    WHERE meal_date = v_today;

END;
$$;


ALTER FUNCTION "public"."reset_demo_meals"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_meal_phase"("p_meal_id" "text", "p_phase" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id UUID;
    v_today DATE;
BEGIN
    v_admin_id := auth.uid();

    v_today :=
        (NOW() AT TIME ZONE 'Asia/Kolkata')::DATE;

    -- Verify authentication

    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Verify administrator role

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_admin_id
        AND role = 'admin'
    ) THEN
        RAISE EXCEPTION
            'Only administrators can manage meal phases';
    END IF;

    -- Validate meal ID

    IF p_meal_id IS NULL OR p_meal_id NOT IN (
        'breakfast',
        'lunch',
        'dinner'
    ) THEN
        RAISE EXCEPTION 'Invalid meal ID';
    END IF;

    -- Validate phase

    IF p_phase IS NULL OR p_phase NOT IN (
        'open',
        'locked',
        'closed'
    ) THEN
        RAISE EXCEPTION 'Invalid meal phase';
    END IF;

    -- Save today's meal phase

    INSERT INTO public.meal_phases (
        meal_id,
        meal_date,
        phase,
        updated_by,
        updated_at
    )
    VALUES (
        p_meal_id,
        v_today,
        p_phase,
        v_admin_id,
        NOW()
    )
    ON CONFLICT (meal_id, meal_date)
    DO UPDATE SET
        phase = EXCLUDED.phase,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW();

END;
$$;


ALTER FUNCTION "public"."set_meal_phase"("p_meal_id" "text", "p_phase" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_meal_schedule"("p_meal_id" "text", "p_declaration_cutoff" time without time zone, "p_service_start" time without time zone, "p_service_end" time without time zone) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
    v_admin_id UUID;
BEGIN

    v_admin_id := auth.uid();

    -- Verify authentication

    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Only administrators can update schedules

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = v_admin_id
        AND role = 'admin'
    ) THEN
        RAISE EXCEPTION
            'Only administrators can update meal schedules';
    END IF;

    -- Validate meal ID

    IF p_meal_id IS NULL OR p_meal_id NOT IN (
        'breakfast',
        'lunch',
        'dinner'
    ) THEN
        RAISE EXCEPTION 'Invalid meal ID';
    END IF;

    -- Validate required timings

    IF p_declaration_cutoff IS NULL
        OR p_service_start IS NULL
        OR p_service_end IS NULL
    THEN
        RAISE EXCEPTION 'All meal timings are required';
    END IF;

    -- Validate chronological order

    IF p_declaration_cutoff >= p_service_start THEN
        RAISE EXCEPTION
            'Declaration cutoff must be before service start';
    END IF;

    IF p_service_start >= p_service_end THEN
        RAISE EXCEPTION
            'Service start must be before service end';
    END IF;

    -- Update the selected meal schedule

    UPDATE public.meal_schedules
    SET
        declaration_cutoff = p_declaration_cutoff,
        service_start = p_service_start,
        service_end = p_service_end,
        updated_at = NOW()
    WHERE meal_id = p_meal_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Meal schedule not found';
    END IF;

END;
$$;


ALTER FUNCTION "public"."update_meal_schedule"("p_meal_id" "text", "p_declaration_cutoff" time without time zone, "p_service_start" time without time zone, "p_service_end" time without time zone) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."meal_feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "meal_id" "text" NOT NULL,
    "meal_date" "date" DEFAULT (("now"() AT TIME ZONE 'Asia/Kolkata'::"text"))::"date" NOT NULL,
    "rating" integer NOT NULL,
    "tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "comment" "text" DEFAULT ''::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "meal_feedback_comment_check" CHECK (("char_length"("comment") <= 1000)),
    CONSTRAINT "meal_feedback_meal_id_check" CHECK (("meal_id" = ANY (ARRAY['breakfast'::"text", 'lunch'::"text", 'dinner'::"text"]))),
    CONSTRAINT "meal_feedback_rating_check" CHECK ((("rating" >= 1) AND ("rating" <= 5)))
);


ALTER TABLE "public"."meal_feedback" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meal_phases" (
    "meal_id" "text" NOT NULL,
    "meal_date" "date" DEFAULT (("now"() AT TIME ZONE 'Asia/Kolkata'::"text"))::"date" NOT NULL,
    "phase" "text" DEFAULT 'open'::"text" NOT NULL,
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "meal_phases_meal_id_check" CHECK (("meal_id" = ANY (ARRAY['breakfast'::"text", 'lunch'::"text", 'dinner'::"text"]))),
    CONSTRAINT "meal_phases_phase_check" CHECK (("phase" = ANY (ARRAY['open'::"text", 'locked'::"text", 'closed'::"text"])))
);


ALTER TABLE "public"."meal_phases" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meal_responses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "meal_id" "text" NOT NULL,
    "meal_date" "date" DEFAULT (("now"() AT TIME ZONE 'Asia/Kolkata'::"text"))::"date" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "checked_in" boolean DEFAULT false NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "meal_responses_check" CHECK (((NOT "checked_in") OR ("status" = 'eating'::"text"))),
    CONSTRAINT "meal_responses_meal_id_check" CHECK (("meal_id" = ANY (ARRAY['breakfast'::"text", 'lunch'::"text", 'dinner'::"text"]))),
    CONSTRAINT "meal_responses_status_check" CHECK (("status" = ANY (ARRAY['eating'::"text", 'skipping'::"text", 'pending'::"text"])))
);


ALTER TABLE "public"."meal_responses" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meal_schedules" (
    "meal_id" "text" NOT NULL,
    "declaration_cutoff" time without time zone NOT NULL,
    "service_start" time without time zone NOT NULL,
    "service_end" time without time zone NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "meal_schedules_meal_id_check" CHECK (("meal_id" = ANY (ARRAY['breakfast'::"text", 'lunch'::"text", 'dinner'::"text"]))),
    CONSTRAINT "valid_meal_schedule" CHECK ((("declaration_cutoff" < "service_start") AND ("service_start" < "service_end")))
);


ALTER TABLE "public"."meal_schedules" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "student_id" "text",
    "role" "text" DEFAULT 'student'::"text" NOT NULL,
    "room" "text",
    "block" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['student'::"text", 'admin'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


ALTER TABLE ONLY "public"."meal_feedback"
    ADD CONSTRAINT "meal_feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meal_phases"
    ADD CONSTRAINT "meal_phases_pkey" PRIMARY KEY ("meal_id", "meal_date");



ALTER TABLE ONLY "public"."meal_responses"
    ADD CONSTRAINT "meal_responses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meal_responses"
    ADD CONSTRAINT "meal_responses_student_id_meal_id_meal_date_key" UNIQUE ("student_id", "meal_id", "meal_date");



ALTER TABLE ONLY "public"."meal_schedules"
    ADD CONSTRAINT "meal_schedules_pkey" PRIMARY KEY ("meal_id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_student_id_key" UNIQUE ("student_id");



ALTER TABLE ONLY "public"."meal_feedback"
    ADD CONSTRAINT "unique_meal_feedback" UNIQUE ("student_id", "meal_id", "meal_date");



CREATE INDEX "meal_feedback_date_idx" ON "public"."meal_feedback" USING "btree" ("meal_date", "created_at" DESC);



ALTER TABLE ONLY "public"."meal_feedback"
    ADD CONSTRAINT "feedback_meal_response_fk" FOREIGN KEY ("student_id", "meal_id", "meal_date") REFERENCES "public"."meal_responses"("student_id", "meal_id", "meal_date") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meal_feedback"
    ADD CONSTRAINT "meal_feedback_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meal_phases"
    ADD CONSTRAINT "meal_phases_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."meal_responses"
    ADD CONSTRAINT "meal_responses_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Admins can manage meal phases" ON "public"."meal_phases" TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



CREATE POLICY "Admins can reset responses" ON "public"."meal_responses" FOR DELETE TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "Admins can view all profiles" ON "public"."profiles" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "Admins can view all responses" ON "public"."meal_responses" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "Authenticated users read meal schedules" ON "public"."meal_schedules" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Students can insert own responses" ON "public"."meal_responses" FOR INSERT TO "authenticated" WITH CHECK ((("student_id" = "auth"."uid"()) AND (NOT "public"."is_admin"())));



CREATE POLICY "Students can update own responses" ON "public"."meal_responses" FOR UPDATE TO "authenticated" USING ((("student_id" = "auth"."uid"()) AND (NOT "public"."is_admin"()))) WITH CHECK ((("student_id" = "auth"."uid"()) AND (NOT "public"."is_admin"())));



CREATE POLICY "Students can view own responses" ON "public"."meal_responses" FOR SELECT TO "authenticated" USING (("student_id" = "auth"."uid"()));



CREATE POLICY "Students read own feedback and admins read all" ON "public"."meal_feedback" FOR SELECT TO "authenticated" USING ((("student_id" = "auth"."uid"()) OR "public"."is_admin"()));



CREATE POLICY "Students submit feedback for checked-in meals" ON "public"."meal_feedback" FOR INSERT TO "authenticated" WITH CHECK ((("student_id" = "auth"."uid"()) AND (NOT "public"."is_admin"()) AND ("meal_date" = (("now"() AT TIME ZONE 'Asia/Kolkata'::"text"))::"date") AND (EXISTS ( SELECT 1
   FROM "public"."meal_responses" "mr"
  WHERE (("mr"."student_id" = "auth"."uid"()) AND ("mr"."meal_id" = "meal_feedback"."meal_id") AND ("mr"."meal_date" = "meal_feedback"."meal_date") AND ("mr"."status" = 'eating'::"text") AND ("mr"."checked_in" = true))))));



CREATE POLICY "Users can view meal phases" ON "public"."meal_phases" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Users can view own profile" ON "public"."profiles" FOR SELECT TO "authenticated" USING (("id" = "auth"."uid"()));



ALTER TABLE "public"."meal_feedback" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."meal_phases" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."meal_responses" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."meal_schedules" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































REVOKE ALL ON FUNCTION "public"."check_in_meal"("p_meal_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_in_meal"("p_meal_id" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."declare_meal"("p_meal_id" "text", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."declare_meal"("p_meal_id" "text", "p_status" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_meal_schedule_state"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_meal_schedule_state"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."reset_demo_meals"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reset_demo_meals"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_meal_phase"("p_meal_id" "text", "p_phase" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_meal_phase"("p_meal_id" "text", "p_phase" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."update_meal_schedule"("p_meal_id" "text", "p_declaration_cutoff" time without time zone, "p_service_start" time without time zone, "p_service_end" time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_meal_schedule"("p_meal_id" "text", "p_declaration_cutoff" time without time zone, "p_service_start" time without time zone, "p_service_end" time without time zone) TO "authenticated";


















GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."meal_feedback" TO "service_role";
GRANT SELECT,INSERT ON TABLE "public"."meal_feedback" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."meal_phases" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."meal_phases" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."meal_responses" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."meal_responses" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."meal_schedules" TO "service_role";
GRANT SELECT ON TABLE "public"."meal_schedules" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."profiles" TO "service_role";
GRANT SELECT ON TABLE "public"."profiles" TO "authenticated";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "service_role";