import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';

import WebSocket from 'ws';

const url = 'http://127.0.0.1:54321';

const key = process.env.LOCAL_SUPABASE_KEY;

if (!key) {
    throw new Error('Missing LOCAL_SUPABASE_KEY');
}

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
    const studentProfile = await login(
        student,
        'student@mealcheck.example',
        process.env.LOCAL_STUDENT_PASSWORD,
        'student'
    );

    const adminProfile = await login(
        admin,
        'admin@mealcheck.example',
        process.env.LOCAL_ADMIN_PASSWORD,
        'admin'
    );

    assert.equal(
        studentProfile.institution_id,
        adminProfile.institution_id
    );

    assert.equal(
        studentProfile.hostel_id,
        adminProfile.hostel_id
    );

    console.log('PASS: Institution and hostel assignment');

    // Student meal sessions.

    const { data: meals, error: mealError } =
        await student.rpc('get_hostel_meal_state', {
            p_hostel_id: studentProfile.hostel_id,
        });

    if (mealError) throw mealError;

    assert.equal(meals.length, 3);

    console.log('PASS: Student meal sessions loaded');

    // Real administrator analytics.

    const { data: analytics, error: analyticsError } =
        await admin.rpc('get_hostel_meal_analytics', {
            p_hostel_id: adminProfile.hostel_id,
            p_buffer_percent: 5,
        });

    if (analyticsError) throw analyticsError;

    assert.equal(analytics.length, 3);

    for (const meal of analytics) {
        assert.equal(Number(meal.total_students), 1);
    }

    console.log('PASS: Real administrator analytics');

    // Student must not access admin analytics.

    const { error: unauthorizedError } =
        await student.rpc('get_hostel_meal_analytics', {
            p_hostel_id: studentProfile.hostel_id,
            p_buffer_percent: 5,
        });

    assert.equal(unauthorizedError?.code, '42501');

    console.log('PASS: Student admin access blocked');

    // Administrator student management.

    const { data: students, error: studentsError } =
        await admin.rpc('get_managed_students', {
            p_hostel_id: adminProfile.hostel_id,
        });

    if (studentsError) throw studentsError;

    assert.equal(students.length, 1);
    assert.equal(students[0].id, studentProfile.id);

    console.log('PASS: Administrator student management');

    // Student meal history.

    const { data: history, error: historyError } =
        await student.rpc('get_student_meal_history', {
            p_days: 30,
        });

    if (historyError) throw historyError;

    assert.ok(Array.isArray(history));

    console.log('PASS: Student meal history');

    // Feedback summary.

    const { data: feedback, error: feedbackError } =
        await admin.rpc('get_hostel_feedback_summary', {
            p_hostel_id: adminProfile.hostel_id,
            p_days: 7,
        });

    if (feedbackError) throw feedbackError;

    assert.equal(feedback.length, 1);

    console.log('PASS: Feedback analytics');

    console.log(
        '\nSUCCESS: All local authentication and API tests passed.'
    );
}

try {
    await main();
} catch (error) {
    console.error('TEST FAILED:', error.message);
    process.exitCode = 1;
} finally {
    await Promise.allSettled([
        student.auth.signOut(),
        admin.auth.signOut(),
    ]);
}