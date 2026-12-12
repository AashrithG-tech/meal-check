import { createClient } from '@supabase/supabase-js'
import WebSocket from 'ws'

const url = 'http://127.0.0.1:54321'

const key = process.env.LOCAL_SUPABASE_KEY
const adminPassword = process.env.LOCAL_ADMIN_PASSWORD
const studentPassword = process.env.LOCAL_STUDENT_PASSWORD

if (!key || !adminPassword || !studentPassword) {
    throw new Error('Missing local test environment variables')
}

function createTestClient() {

    return createClient(url, key, {

        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },

        realtime: {
            transport: WebSocket,
        },

    })

}

const admin = createTestClient()
const student = createTestClient()

let studentId = null
let restoreRequired = false
let passed = 0

function assert(condition, message) {

    if (!condition) {
        throw new Error(`FAIL: ${message}`)
    }

    passed++

    console.log(`PASS ${passed}: ${message}`)

}

async function setActive(active) {

    const { error } = await admin.rpc(
        'set_student_active',
        {
            p_student_id: studentId,
            p_is_active: active,
        }
    )

    if (error) throw error

}

async function run() {

    console.log('\n======================================')
    console.log('MealCheck Account Lifecycle Test')
    console.log('======================================\n')

    try {

        // 1. Authenticate both accounts.

        const adminLogin =
            await admin.auth.signInWithPassword({
                email: 'admin@mealcheck.example',
                password: adminPassword,
            })

        assert(
            !adminLogin.error && adminLogin.data.session,
            'Administrator authentication'
        )

        const studentLogin =
            await student.auth.signInWithPassword({
                email: 'student@mealcheck.example',
                password: studentPassword,
            })

        assert(
            !studentLogin.error && studentLogin.data.session,
            'Student authentication'
        )

        studentId = studentLogin.data.user.id

        const accessToken =
            studentLogin.data.session.access_token


        // 2. Verify the original account status.

        const profileResult = await admin
            .from('profiles')
            .select('is_active, role')
            .eq('id', studentId)
            .single()

        if (
            profileResult.error ||
            profileResult.data?.is_active !== true ||
            profileResult.data?.role !== 'student'
        ) {

            throw new Error(
                'The demo student must initially be active. ' +
                'No account changes have been made.'
            )

        }


        // 3. Verify active membership.

        const beforeInstitution =
            await student.rpc('current_institution_id')

        assert(
            !beforeInstitution.error &&
            Boolean(beforeInstitution.data),
            'Active institution membership'
        )

        const beforeHostel =
            await student.rpc('current_hostel_id')

        assert(
            !beforeHostel.error &&
            Boolean(beforeHostel.data),
            'Active hostel membership'
        )

        const hostelId = beforeHostel.data


        // Create a client using the original JWT.
        // It will not refresh its authentication token.

        const existingTokenClient = createClient(
            url,
            key,
            {
                global: {
                    headers: {
                        Authorization: `Bearer ${accessToken}`,
                    },
                },
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                    detectSessionInUrl: false,
                },
                realtime: {
                    transport: WebSocket,
                },
            }
        )


        // Verify the fixed-token client before deactivation.

        const tokenBaseline =
            await existingTokenClient.rpc('current_hostel_id')

        assert(
            !tokenBaseline.error &&
            tokenBaseline.data === hostelId,
            'Existing access token works before deactivation'
        )


        // 4. Deactivate the student.

        restoreRequired = true

        await setActive(false)

        const inactiveProfile = await admin
            .from('profiles')
            .select('is_active')
            .eq('id', studentId)
            .single()

        assert(
            !inactiveProfile.error &&
            inactiveProfile.data?.is_active === false,
            'Administrator successfully deactivates student'
        )


        // 5. Test the already-issued JWT.

        const inactiveInstitution =
            await existingTokenClient.rpc(
                'current_institution_id'
            )

        assert(
            !inactiveInstitution.error &&
            inactiveInstitution.data === null,
            'Existing token loses institution membership'
        )

        const inactiveHostel =
            await existingTokenClient.rpc(
                'current_hostel_id'
            )

        assert(
            !inactiveHostel.error &&
            inactiveHostel.data === null,
            'Existing token loses hostel membership'
        )


        // 6. Verify protected schedule access.

        const scheduleResult =
            await existingTokenClient.rpc(
                'get_hostel_meal_state',
                {
                    p_hostel_id: hostelId,
                }
            )

        assert(
            scheduleResult.error?.code === '42501',
            'Deactivated student cannot access meal schedules'
        )


        // 7. Verify direct table isolation.

        const sessionResult = await existingTokenClient
            .from('hostel_meal_sessions')
            .select('id')
            .eq('hostel_id', hostelId)

        assert(
            !sessionResult.error &&
            Array.isArray(sessionResult.data) &&
            sessionResult.data.length === 0,
            'Deactivated student cannot read hostel sessions'
        )


        // 8. Verify notification access.

        const notificationResult =
            await existingTokenClient.rpc(
                'get_my_notifications',
                {
                    p_limit: 10,
                    p_unread_only: false,
                }
            )

        assert(
            notificationResult.error?.code === '42501',
            'Deactivated student cannot retrieve notifications'
        )


        // 9. Restore the original account status.

        await setActive(true)

        restoreRequired = false

        const reactivatedHostel =
            await existingTokenClient.rpc(
                'current_hostel_id'
            )

        assert(
            !reactivatedHostel.error &&
            reactivatedHostel.data === hostelId,
            'Reactivation restores authorized membership'
        )


        console.log('\n======================================')
        console.log(`Lifecycle checks passed: ${passed}/12`)
        console.log('Result: PASS')
        console.log('======================================\n')

    } finally {

        // Always attempt to restore the demo student.

        if (restoreRequired && studentId) {

            try {

                await setActive(true)

                console.log(
                    'CLEANUP: Demo student reactivated.'
                )

            } catch (error) {

                console.error(
                    'CRITICAL: Restore the demo student manually.',
                    error.message
                )

                process.exitCode = 1

            }

        }

        await Promise.allSettled([
            admin.auth.signOut({ scope: 'local' }),
            student.auth.signOut({ scope: 'local' }),
        ])

    }

}

run().catch(error => {

    console.error(error.message)

    process.exitCode = 1

})