import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'

const url = 'http://127.0.0.1:54321'

const key = process.env.LOCAL_SUPABASE_KEY

const studentPassword =
    process.env.LOCAL_STUDENT_PASSWORD

const adminPassword =
    process.env.LOCAL_ADMIN_PASSWORD

// Ensure all required local credentials are available.

if (!key || !studentPassword || !adminPassword) {

    console.error(
        'FAIL: Required environment variables are missing.'
    )

    console.error(
        'Check LOCAL_SUPABASE_KEY, LOCAL_STUDENT_PASSWORD and LOCAL_ADMIN_PASSWORD in .env.test.local'
    )

    process.exit(1)

}

// Node.js 20 compatible Supabase client.

const supabase = createClient(url, key, {

    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
    },

    realtime: {
        transport: WebSocket,
    },

})

async function run() {

    console.log('\n======================================')
    console.log('MealCheck Authentication Security Test')
    console.log('======================================\n')

    let passed = 0

    // =================================================
    // TEST 1: Block unauthorized public registration
    // =================================================

    const email =
        `security-test-${randomUUID()}@mealcheck.example`

    const password =
        `SecurityTest-${randomUUID()}!`

    const { data, error } =
        await supabase.auth.signUp({
            email,
            password,
        })

    if (!error) {

        throw new Error(
            `Unauthorized signup was accepted. Synthetic test email: ${email}`
        )

    }

    const signupDisabled =
        error.code === 'signup_disabled' ||
        /signup.*disabled|signups not allowed|signup.*not allowed/i
            .test(error.message)

    if (!signupDisabled) {

        throw new Error(
            `Unexpected signup error: ${error.code} - ${error.message}`
        )

    }

    if (data?.session || data?.user) {

        throw new Error(
            'Unauthorized signup returned an account.'
        )

    }

    console.log(
        'PASS 1: Unauthorized public signup blocked.'
    )

    passed++

    // =================================================
    // TEST 2: Existing student authentication
    // =================================================

    const studentLogin =
        await supabase.auth.signInWithPassword({

            email: 'student@mealcheck.example',
            password: studentPassword,

        })

    if (
        studentLogin.error ||
        !studentLogin.data.session
    ) {

        throw new Error(
            `Student login failed: ${studentLogin.error?.message}`
        )

    }

    console.log(
        'PASS 2: Existing student authentication works.'
    )

    passed++

    // =================================================
    // TEST 3: Student profile authorization
    // =================================================

    const studentId =
        studentLogin.data.user.id

    const {
        data: studentProfile,
        error: studentProfileError,
    } = await supabase
        .from('profiles')
        .select('id, role, is_active')
        .eq('id', studentId)
        .single()

    if (
        studentProfileError ||
        studentProfile?.role !== 'student' ||
        studentProfile?.is_active !== true
    ) {

        throw new Error(
            'Student profile authorization failed.'
        )

    }

    console.log(
        'PASS 3: Active student profile accessible.'
    )

    passed++

    const studentLogout =
        await supabase.auth.signOut({
            scope: 'local',
        })

    if (studentLogout.error) {

        throw new Error(
            `Student logout failed: ${studentLogout.error.message}`
        )

    }

    // =================================================
    // TEST 4: Existing administrator authentication
    // =================================================

    const adminLogin =
        await supabase.auth.signInWithPassword({

            email: 'admin@mealcheck.example',
            password: adminPassword,

        })

    if (
        adminLogin.error ||
        !adminLogin.data.session
    ) {

        throw new Error(
            `Administrator login failed: ${adminLogin.error?.message}`
        )

    }

    console.log(
        'PASS 4: Existing administrator authentication works.'
    )

    passed++

    // =================================================
    // TEST 5: Administrator profile authorization
    // =================================================

    const adminId =
        adminLogin.data.user.id

    const {
        data: adminProfile,
        error: adminProfileError,
    } = await supabase
        .from('profiles')
        .select('id, role, is_active')
        .eq('id', adminId)
        .single()

    if (
        adminProfileError ||
        adminProfile?.role !== 'admin' ||
        adminProfile?.is_active !== true
    ) {

        throw new Error(
            'Administrator profile authorization failed.'
        )

    }

    console.log(
        'PASS 5: Active administrator profile accessible.'
    )

    passed++

    const adminLogout =
        await supabase.auth.signOut({
            scope: 'local',
        })

    if (adminLogout.error) {

        throw new Error(
            `Administrator logout failed: ${adminLogout.error.message}`
        )

    }

    // =================================================
    // RESULTS
    // =================================================

    console.log('\n======================================')
    console.log(`Security checks passed: ${passed}/5`)
    console.log('Result: PASS')
    console.log('======================================\n')

}

run().catch(error => {

    console.error('\nFAIL:', error.message)
    process.exitCode = 1

})