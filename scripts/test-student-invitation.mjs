import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const url = 'http://127.0.0.1:54321';
const key = process.env.LOCAL_SUPABASE_KEY;

const studentId =
    'ac8d9adb-2e80-4301-9ed0-7ce6ef6164e3';

if (
    !key ||
    !process.env.LOCAL_ADMIN_PASSWORD ||
    !process.env.LOCAL_STUDENT_PASSWORD
) {
    throw new Error('Missing test environment variables');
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
    });
}

const admin = createTestClient();
const student = createTestClient();

async function invite(token, id) {

    const headers = {
        'Content-Type': 'application/json',
        apikey: key,
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(
        `${url}/functions/v1/invite-student`,
        {
            method: 'POST',
            headers,
            body: JSON.stringify({
                student_id: id,
            }),
        }
    );

    return {
        status: response.status,
        body: await response.json(),
    };
}

async function main() {

    const unauthorized = await invite(null, studentId);

    assert.equal(unauthorized.status, 401);

    console.log('PASS: Unauthenticated invitation blocked');


    const { data: adminAuth, error: adminError } =
        await admin.auth.signInWithPassword({
            email: 'admin@mealcheck.example',
            password: process.env.LOCAL_ADMIN_PASSWORD,
        });

    if (adminError) throw adminError;

    console.log('PASS: Administrator authenticated');


    const { data: studentAuth, error: studentError } =
        await student.auth.signInWithPassword({
            email: 'student@mealcheck.example',
            password: process.env.LOCAL_STUDENT_PASSWORD,
        });

    if (studentError) throw studentError;

    const forbidden = await invite(
        studentAuth.session.access_token,
        studentId
    );

    assert.equal(forbidden.status, 403);

    console.log('PASS: Student invitation access blocked');


    const invalid = await invite(
        adminAuth.session.access_token,
        'invalid-id'
    );

    assert.equal(invalid.status, 400);

    console.log('PASS: Invalid student identifier rejected');


    const missing = await invite(
        adminAuth.session.access_token,
        '00000000-0000-4000-8000-000000000099'
    );

    assert.equal(missing.status, 404);

    console.log('PASS: Unknown student rejected');


    const invitation = await invite(
        adminAuth.session.access_token,
        studentId
    );

    assert.equal(
        invitation.status,
        200,
        JSON.stringify(invitation.body)
    );

    assert.equal(invitation.body.success, true);
    assert.equal(invitation.body.student_id, studentId);

    console.log('PASS: Password setup email requested');

    console.log('\nSUCCESS: Invitation API tests passed.');

    console.log(
        'Verify email delivery at http://127.0.0.1:54324'
    );
}

try {

    await main();

} catch (error) {

    console.error('TEST FAILED:', error.message);

    process.exitCode = 1;

} finally {

    await Promise.allSettled([
        admin.auth.signOut(),
        student.auth.signOut(),
    ]);
}