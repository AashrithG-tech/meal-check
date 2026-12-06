import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const url = 'http://127.0.0.1:54321';

const key = process.env.LOCAL_SUPABASE_KEY;
const studentPassword = process.env.LOCAL_STUDENT_PASSWORD;
const adminPassword = process.env.LOCAL_ADMIN_PASSWORD;

if (!key) {
    throw new Error('Missing LOCAL_SUPABASE_KEY');
}

if (!studentPassword) {
    throw new Error('Missing LOCAL_STUDENT_PASSWORD');
}

if (!adminPassword) {
    throw new Error('Missing LOCAL_ADMIN_PASSWORD');
}

// Create isolated Supabase test clients.

const createTestClient = () =>
    createClient(url, key, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
        },
        realtime: {
            transport: WebSocket,
        },
    });

const student = createTestClient();
const admin = createTestClient();

// Authenticate and validate the user's profile.

async function login(client, email, password, expectedRole) {
    const { data, error } =
        await client.auth.signInWithPassword({
            email,
            password,
        });

    if (error) throw error;

    assert.ok(data.user);
    assert.ok(data.session);

    const { data: profile, error: profileError } =
        await client
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .single();

    if (profileError) throw profileError;

    assert.equal(profile.role, expectedRole);
    assert.equal(profile.is_active, true);
    assert.ok(profile.institution_id);
    assert.ok(profile.hostel_id);

    console.log(`PASS: ${expectedRole} login`);
    console.log(`PASS: ${expectedRole} profile loaded`);

    return profile;
}

async function main() {

    // ==========================================
    // 1. AUTHENTICATION
    // ==========================================

    const studentProfile = await login(
        student,
        'student@mealcheck.example',
        studentPassword,
        'student'
    );

    const adminProfile = await login(
        admin,
        'admin@mealcheck.example',
        adminPassword,
        'admin'
    );

    // ==========================================
    // 2. INSTITUTION AND HOSTEL ASSIGNMENT
    // ==========================================

    assert.equal(
        studentProfile.institution_id,
        adminProfile.institution_id
    );

    assert.equal(
        studentProfile.hostel_id,
        adminProfile.hostel_id
    );

    console.log('PASS: Institution and hostel assignment');

    // ==========================================
    // 3. STUDENT MEAL SESSIONS
    // ==========================================

    const { data: meals, error: mealError } =
        await student.rpc('get_hostel_meal_state', {
            p_hostel_id: studentProfile.hostel_id,
        });

    if (mealError) throw mealError;

    assert.ok(Array.isArray(meals));
    assert.equal(meals.length, 3);

    assert.deepEqual(
        meals.map(meal => meal.meal_id).sort(),
        ['breakfast', 'dinner', 'lunch']
    );

    console.log('PASS: Student meal sessions loaded');

    // ==========================================
    // 4. REAL ADMINISTRATOR ANALYTICS
    // ==========================================

    const { data: analytics, error: analyticsError } =
        await admin.rpc('get_hostel_meal_analytics', {
            p_hostel_id: adminProfile.hostel_id,
            p_buffer_percent: 5,
        });

    if (analyticsError) throw analyticsError;

    assert.ok(Array.isArray(analytics));
    assert.equal(analytics.length, 3);

    assert.deepEqual(
        analytics.map(meal => meal.session_id).sort(),
        meals.map(meal => meal.session_id).sort()
    );

    for (const meal of analytics) {

        // Retrieve the actual session snapshot metadata.

        const { data: session, error: sessionError } =
            await admin
                .from('hostel_meal_sessions')
                .select('id, roster_captured_at')
                .eq('id', meal.session_id)
                .single();

        if (sessionError) throw sessionError;

        if (session.roster_captured_at === null) {

            // Legacy sessions have unknown populations.

            assert.equal(meal.total_students, null);
            assert.equal(meal.pending_students, null);
            assert.equal(meal.recommended_portions, null);
            assert.equal(meal.potential_portions_saved, null);

            console.log(
                `PASS: ${meal.meal_id} unknown legacy roster handled`
            );

        } else {

            // New sessions have captured historical rosters.

            const { count, error: rosterError } =
                await admin
                    .from('hostel_meal_session_students')
                    .select('student_id', {
                        count: 'exact',
                        head: true,
                    })
                    .eq('session_id', meal.session_id);

            if (rosterError) throw rosterError;

            assert.notEqual(meal.total_students, null);
            assert.notEqual(count, null);

            const total = Number(meal.total_students);
            const confirmed = Number(meal.confirmed_students);
            const skipping = Number(meal.skipping_students);
            const pending = Number(meal.pending_students);
            const attended = Number(meal.checked_in_students);

            assert.equal(total, count);

            assert.notEqual(meal.pending_students, null);
            assert.notEqual(meal.recommended_portions, null);
            assert.notEqual(meal.potential_portions_saved, null);

            assert.equal(
                confirmed + skipping + pending,
                total
            );

            assert.ok(attended <= confirmed);

            const expectedPortions = Math.min(
                total,
                confirmed + Math.min(
                    pending,
                    Math.ceil(total * 0.05)
                )
            );

            assert.equal(
                Number(meal.recommended_portions),
                expectedPortions
            );

            assert.equal(
                Number(meal.potential_portions_saved),
                total - expectedPortions
            );

            console.log(
                `PASS: ${meal.meal_id} captured roster verified`
            );
        }
    }

    console.log('PASS: Real administrator analytics');

    // ==========================================
    // 5. STUDENT AUTHORIZATION
    // ==========================================

    const { error: unauthorizedError } =
        await student.rpc('get_hostel_meal_analytics', {
            p_hostel_id: studentProfile.hostel_id,
            p_buffer_percent: 5,
        });

    assert.equal(unauthorizedError?.code, '42501');

    console.log('PASS: Student admin access blocked');

    // ==========================================
    // 6. ADMINISTRATOR STUDENT MANAGEMENT
    // ==========================================

    const { data: students, error: studentsError } =
        await admin.rpc('get_managed_students', {
            p_hostel_id: adminProfile.hostel_id,
        });

    if (studentsError) throw studentsError;

    assert.ok(Array.isArray(students));
    assert.equal(students.length, 1);
    assert.equal(students[0].id, studentProfile.id);

    console.log('PASS: Administrator student management');

    // ==========================================
    // 7. STUDENT MEAL HISTORY
    // ==========================================

    const { data: history, error: historyError } =
        await student.rpc('get_student_meal_history', {
            p_days: 30,
        });

    if (historyError) throw historyError;

    assert.ok(Array.isArray(history));

    console.log('PASS: Student meal history');

    // ==========================================
    // 8. FEEDBACK ANALYTICS
    // ==========================================

    const { data: feedback, error: feedbackError } =
        await admin.rpc('get_hostel_feedback_summary', {
            p_hostel_id: adminProfile.hostel_id,
            p_days: 7,
        });

    if (feedbackError) throw feedbackError;

    assert.ok(Array.isArray(feedback));
    assert.equal(feedback.length, 1);

    console.log('PASS: Feedback analytics');

    // ==========================================
    // SUCCESS
    // ==========================================

    console.log(
        '\nSUCCESS: All local authentication and API tests passed.'
    );
}

try {
    await main();

} catch (error) {

    console.error('\nTEST FAILED:', error.message);

    if (error.code) {
        console.error('Error code:', error.code);
    }

    if (error.details) {
        console.error('Details:', error.details);
    }

    if (error.hint) {
        console.error('Hint:', error.hint);
    }

    process.exitCode = 1;

} finally {

    await Promise.allSettled([
        student.auth.signOut(),
        admin.auth.signOut(),
    ]);
}