import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
    "Access-Control-Allow-Origin": "http://localhost:5174",
    "Access-Control-Allow-Headers":
        "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(
    body: Record<string, unknown>,
    status = 200
) {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
        },
    });
}

Deno.serve(async (req: Request) => {

    // Handle browser preflight requests.

    if (req.method === "OPTIONS") {
        return new Response(null, {
            status: 204,
            headers: corsHeaders,
        });
    }

    if (req.method !== "POST") {
        return respond({
            success: false,
            message: "Method not allowed",
        }, 405);
    }

    try {

        // ==========================================
        // 1. SERVER ENVIRONMENT
        // ==========================================

        const supabaseUrl =
            Deno.env.get("SUPABASE_URL");

        const anonKey =
            Deno.env.get("SUPABASE_ANON_KEY");

        const serviceRoleKey =
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

        if (
            !supabaseUrl ||
            !anonKey ||
            !serviceRoleKey
        ) {
            console.error(
                "Missing Supabase environment configuration"
            );

            return respond({
                success: false,
                message: "Server configuration error",
            }, 500);
        }


        // ==========================================
        // 2. VERIFY AUTHENTICATION
        // ==========================================

        const authorization =
            req.headers.get("Authorization");

        if (!authorization?.startsWith("Bearer ")) {
            return respond({
                success: false,
                message: "Authentication required",
            }, 401);
        }

        const token =
            authorization.slice(7).trim();

        const userClient = createClient(
            supabaseUrl,
            anonKey,
            {
                global: {
                    headers: {
                        Authorization: authorization,
                    },
                },
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                },
            }
        );

        const {
            data: { user },
            error: authError,
        } = await userClient.auth.getUser(token);

        if (authError || !user) {
            return respond({
                success: false,
                message: "Invalid authentication session",
            }, 401);
        }


        // ==========================================
        // 3. VERIFY ADMINISTRATOR
        // ==========================================

        const {
            data: profile,
            error: profileError,
        } = await userClient
            .from("profiles")
            .select("id, role, institution_id, is_active")
            .eq("id", user.id)
            .single();

        if (
            profileError ||
            !profile ||
            profile.role !== "admin" ||
            !profile.is_active ||
            !profile.institution_id
        ) {
            return respond({
                success: false,
                message: "Administrator access required",
            }, 403);
        }


        // ==========================================
        // 4. READ STUDENT DETAILS
        // ==========================================

        let body;

        try {
            body = await req.json();
        } catch {
            return respond({
                success: false,
                message: "Invalid JSON request",
            }, 400);
        }

        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body)
        ) {
            return respond({
                success: false,
                message: "Invalid request body",
            }, 400);
        }

        const requiredFields = [
            "name",
            "registration_number",
            "email",
            "hostel_id",
        ];

        for (const field of requiredFields) {

            if (typeof body[field] !== "string") {
                return respond({
                    success: false,
                    message: `Invalid field: ${field}`,
                }, 400);
            }
        }

        for (const field of ["room", "block"]) {

            if (
                body[field] !== undefined &&
                body[field] !== null &&
                typeof body[field] !== "string"
            ) {
                return respond({
                    success: false,
                    message: `Invalid field: ${field}`,
                }, 400);
            }
        }

        const uuidPattern =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (!uuidPattern.test(body.hostel_id)) {
            return respond({
                success: false,
                message: "Invalid hostel identifier",
            }, 400);
        }


        // ==========================================
        // 5. BACKEND VALIDATION
        // ==========================================

        const {
            data: validation,
            error: validationError,
        } = await userClient.rpc(
            "validate_student_onboarding",
            {
                p_name: body.name,
                p_registration_number:
                body.registration_number,
                p_email: body.email,
                p_hostel_id: body.hostel_id,
                p_room: body.room ?? null,
                p_block: body.block ?? null,
            }
        );

        if (validationError) {

            if (validationError.code === "42501") {
                return respond({
                    success: false,
                    message: "Unauthorized onboarding request",
                }, 403);
            }

            console.error(
                "Onboarding validation failed",
                validationError.code
            );

            return respond({
                success: false,
                message: "Unable to validate registration",
            }, 500);
        }

        if (!validation?.valid) {
            return respond({
                success: false,
                message: "Student validation failed",
                errors: validation?.errors ?? [],
            }, 422);
        }

        const normalized = validation.normalized;


        // ==========================================
        // 6. PRIVILEGED SERVER CLIENT
        // ==========================================

        const adminClient = createClient(
            supabaseUrl,
            serviceRoleKey,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                },
            }
        );


        // ==========================================
        // 7. CREATE STUDENT AUTH ACCOUNT
        // ==========================================

        const temporaryPassword =
            crypto.randomUUID() +
            crypto.randomUUID();

        const {
            data: created,
            error: creationError,
        } = await adminClient.auth.admin.createUser({
            email: normalized.email,

            password: temporaryPassword,

            email_confirm: false,

            app_metadata: {
                mealcheck_provisioning: {
                    admin_id: user.id,
                    institution_id:
                    normalized.institution_id,
                    hostel_id:
                    normalized.hostel_id,
                    name:
                    normalized.name,
                    registration_number:
                    normalized.registration_number,
                    room:
                    normalized.room,
                    block:
                    normalized.block,
                },
            },
        });

        if (creationError || !created.user) {

            console.error(
                "Student provisioning failed",
                creationError?.code
            );

            if (
                creationError?.code === "email_exists" ||
                creationError?.code === "user_already_exists"
            ) {
                return respond({
                    success: false,
                    message: "Unable to register this account",
                }, 409);
            }

            return respond({
                success: false,
                message: "Unable to provision student account",
            }, 500);
        }


        // ==========================================
        // 8. VERIFY CREATED PROFILE
        // ==========================================

        const {
            data: createdProfile,
            error: createdProfileError,
        } = await adminClient
            .from("profiles")
            .select(
                "id, name, student_id, role, " +
                "institution_id, hostel_id, room, block"
            )
            .eq("id", created.user.id)
            .single();

        if (
            createdProfileError ||
            !createdProfile ||
            createdProfile.role !== "student" ||
            createdProfile.institution_id !==
            normalized.institution_id ||
            createdProfile.hostel_id !==
            normalized.hostel_id
        ) {
            console.error(
                "Provisioned profile verification failed",
                created.user.id
            );

            return respond({
                success: false,
                message:
                    "Account created but verification failed. " +
                    "Administrator review required.",
            }, 500);
        }


        // ==========================================
        // 9. SUCCESS
        // ==========================================

        return respond({
            success: true,
            message: "Student account provisioned successfully",
            student: createdProfile,
            invitation_pending: true,
        }, 201);

    } catch (error) {

        console.error(
            "Unexpected provisioning error",
            error instanceof Error
                ? error.name
                : "Unknown error"
        );

        return respond({
            success: false,
            message: "Unexpected server error",
        }, 500);
    }
});