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

        // 1. Load server environment variables.

        const url = Deno.env.get("SUPABASE_URL");
        const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
        const serviceKey =
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

        if (!url || !anonKey || !serviceKey) {
            return respond({
                success: false,
                message: "Server configuration error",
            }, 500);
        }


        // 2. Verify caller authentication.

        const authorization =
            req.headers.get("Authorization");

        if (!authorization?.startsWith("Bearer ")) {
            return respond({
                success: false,
                message: "Authentication required",
            }, 401);
        }

        const userClient = createClient(url, anonKey, {
            global: {
                headers: {
                    Authorization: authorization,
                },
            },
            auth: {
                persistSession: false,
                autoRefreshToken: false,
            },
        });

        const {
            data: { user },
            error: authError,
        } = await userClient.auth.getUser(
            authorization.slice(7).trim()
        );

        if (authError || !user) {
            return respond({
                success: false,
                message: "Invalid authentication session",
            }, 401);
        }


        // 3. Verify administrator authorization.

        const {
            data: isAdmin,
            error: adminError,
        } = await userClient.rpc("is_admin");

        if (adminError || isAdmin !== true) {
            return respond({
                success: false,
                message: "Administrator access required",
            }, 403);
        }


        // 4. Validate the requested student ID.

        let body;

        try {
            body = await req.json();
        } catch {
            return respond({
                success: false,
                message: "Invalid JSON request",
            }, 400);
        }

        const studentId = body?.student_id;

        const uuidPattern =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (
            typeof studentId !== "string" ||
            !uuidPattern.test(studentId)
        ) {
            return respond({
                success: false,
                message: "Invalid student identifier",
            }, 400);
        }


        // 5. Verify student access through RLS.

        const {
            data: student,
            error: studentError,
        } = await userClient
            .from("profiles")
            .select(
                "id, role, institution_id, hostel_id, is_active"
            )
            .eq("id", studentId)
            .eq("role", "student")
            .maybeSingle();

        if (
            studentError ||
            !student ||
            !student.is_active ||
            !student.hostel_id
        ) {
            return respond({
                success: false,
                message: "Student unavailable",
            }, 404);
        }

        const {
            data: canAccessHostel,
            error: hostelError,
        } = await userClient.rpc(
            "can_access_hostel",
            {
                p_hostel_id: student.hostel_id,
            }
        );

        if (hostelError || canAccessHostel !== true) {
            return respond({
                success: false,
                message: "Student unavailable",
            }, 404);
        }


        // 6. Retrieve the student's actual Auth email.

        const adminClient = createClient(
            url,
            serviceKey,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                },
            }
        );

        const {
            data: account,
            error: accountError,
        } = await adminClient.auth.admin.getUserById(
            student.id
        );

        if (accountError || !account.user?.email) {
            return respond({
                success: false,
                message: "Student account unavailable",
            }, 404);
        }

        const metadata =
            account.user.app_metadata?.mealcheck_provisioning;

        if (
            !metadata ||
            metadata.institution_id !== student.institution_id
        ) {
            return respond({
                success: false,
                message: "Account is not eligible for onboarding",
            }, 409);
        }


        // 7. LOCAL DEVELOPMENT SAFETY.
        // Never send invitations to real email addresses
        // while testing this implementation.

        if (
            !account.user.email
                .toLowerCase()
                .endsWith("@mealcheck.example")
        ) {
            return respond({
                success: false,
                message: "Only synthetic test accounts are permitted",
            }, 403);
        }


        // 8. Send a secure password setup link.

        const mailClient = createClient(url, anonKey, {
            auth: {
                persistSession: false,
                autoRefreshToken: false,
            },
        });

        const { error: invitationError } =
            await mailClient.auth.resetPasswordForEmail(
                account.user.email,
                {
                    redirectTo:
                        "http://localhost:5174/set-password",
                }
            );

        if (invitationError) {

            console.error(
                "Invitation request failed",
                invitationError.code
            );

            return respond({
                success: false,
                message: "Unable to request password setup email",
            }, invitationError.status === 429 ? 429 : 502);
        }


        // 9. Return a safe response.
        // Never return passwords or recovery tokens.

        return respond({
            success: true,
            message: "Password setup email requested",
            student_id: student.id,
        }, 200);

    } catch (error) {

        console.error(
            "Unexpected invitation error",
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