import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';

const url = 'http://127.0.0.1:54321';

const key = process.env.LOCAL_SUPABASE_KEY;
const adminPassword = process.env.LOCAL_ADMIN_PASSWORD;
const studentPassword = process.env.LOCAL_STUDENT_PASSWORD;

if (!key || !adminPassword || !studentPassword) {
    throw new Error('Missing local test environment variables');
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

const admin = createTestClient();
const student = createTestClient();

const testId = randomUUID();

let createdStudentId = null;

async function login(client, email, password) {

    const { data, error } =
        await client.auth.signInWithPassword({
            email,
            password,
        });

    if (error) throw error;

    assert.ok(data.user);
    assert.ok(data.session);

    return data;
}

async function provision(token, payload) {

    const response = await fetch(
        `${url}/functions/v1/provision-student`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                apikey: key,
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
        }
    );

    const body = await response.json();

    return {
        status: response.status,
        body,
    };
}

async function main() {

    // ==========================================
    // 1. ADMINISTRATOR AUTHENTICATION
    // ==========================================

    const adminAuth = await login(
        admin,
        'admin@mealcheck.example',
        adminPassword
    );

    console.log('PASS: Administrator authenticated');

    const adminToken =
        adminAuth.session.access_token;

    const { data: adminProfile, error: profileError } =
        await admin
            .from('profiles')
            .select('*')
            .eq('id', adminAuth.user.id)
            .single();

    if (profileError) throw profileError;

    assert.equal(adminProfile.role, 'admin');
    assert.ok(adminProfile.institution_id);
    assert.ok(adminProfile.hostel_id);

    console.log('PASS: Administrator profile verified');


    // ==========================================
    // 2. STUDENT AUTHENTICATION
    // ==========================================

    const studentAuth = await login(
        student,
        'student@mealcheck.example',
        studentPassword
    );

    const studentToken =
        studentAuth.session.access_token;

    console.log('PASS: Student authenticated');


    // ==========================================
    // 3. SYNTHETIC STUDENT DATA
    // ==========================================

    const payload = {
        name: '  Provisioning Test Student  ',
        registration_number: `test-${testId}`,
        email: `provision-${testId}@mealcheck.example`,
        hostel_id: adminProfile.hostel_id,
        room: ' 301 ',
        block: ' B ',
    };


    // ==========================================
    // 4. BLOCK UNAUTHORIZED STUDENT
    // ==========================================

    const unauthorized = await provision(
        studentToken,
        payload
    );

    assert.equal(
        unauthorized.status,
        403,
        JSON.stringify(unauthorized.body)
    );

    console.log('PASS: Student provisioning access blocked');


    // ==========================================
    // 5. INVALID STUDENT DETAILS
    // ==========================================

    const invalid = await provision(
        adminToken,
        {
            ...payload,
            name: '',
            email: 'invalid-email',
        }
    );

    assert.equal(
        invalid.status,
        422,
        JSON.stringify(invalid.body)
    );

    assert.equal(invalid.body.success, false);
    assert.ok(Array.isArray(invalid.body.errors));

    console.log('PASS: Invalid student registration rejected');


    // ==========================================
    // 6. INVALID HOSTEL
    // ==========================================

    const invalidHostel = await provision(
        adminToken,
        {
            ...payload,
            hostel_id: randomUUID(),
        }
    );

    assert.equal(
        invalidHostel.status,
        422,
        JSON.stringify(invalidHostel.body)
    );

    console.log('PASS: Unauthorized hostel assignment blocked');


    // ==========================================
    // 7. CREATE STUDENT ACCOUNT
    // ==========================================

    const created = await provision(
        adminToken,
        payload
    );

    assert.equal(
        created.status,
        201,
        JSON.stringify(created.body)
    );

    assert.equal(created.body.success, true);

    assert.ok(created.body.student?.id);

    createdStudentId = created.body.student.id;

    assert.equal(
        created.body.invitation_pending,
        true
    );

    console.log('PASS: Student account provisioned');
    console.log('PASS: Invitation pending');


    // ==========================================
    // 8. VERIFY DATABASE PROFILE
    // ==========================================

    const { data: profile, error: createdProfileError } =
        await admin
            .from('profiles')
            .select('*')
            .eq('id', createdStudentId)
            .single();

    if (createdProfileError) throw createdProfileError;

    assert.equal(
        profile.name,
        'Provisioning Test Student'
    );

    assert.equal(
        profile.student_id,
        payload.registration_number.toUpperCase()
    );

    assert.equal(profile.role, 'student');

    assert.equal(
        profile.institution_id,
        adminProfile.institution_id
    );

    assert.equal(
        profile.hostel_id,
        adminProfile.hostel_id
    );

    assert.equal(profile.room, '301');
    assert.equal(profile.block, 'B');
    assert.equal(profile.is_active, true);

    console.log('PASS: Automatic profile creation verified');
    console.log('PASS: Student details normalized');
    console.log('PASS: Institution and hostel assigned correctly');


    // ==========================================
    // 9. DUPLICATE REGISTRATION
    // ==========================================

    const duplicateRegistration = await provision(
        adminToken,
        {
            ...payload,
            email: `duplicate-${testId}@mealcheck.example`,
        }
    );

    assert.equal(
        duplicateRegistration.status,
        422,
        JSON.stringify(duplicateRegistration.body)
    );

    assert.ok(
        duplicateRegistration.body.errors.some(
            error =>
                error.code === 'DUPLICATE_REGISTRATION'
        )
    );

    console.log('PASS: Duplicate registration blocked');


    // ==========================================
    // 10. DUPLICATE EMAIL
    // ==========================================

    const duplicateEmail = await provision(
        adminToken,
        {
            ...payload,
            registration_number: `dup-${testId}`,
        }
    );

    assert.equal(
        duplicateEmail.status,
        409,
        JSON.stringify(duplicateEmail.body)
    );

    console.log('PASS: Duplicate email blocked');


    // ==========================================
    // 11. ADMINISTRATOR STUDENT LIST
    // ==========================================

    const { data: students, error: studentsError } =
        await admin.rpc('get_managed_students', {
            p_hostel_id: adminProfile.hostel_id,
        });

    if (studentsError) throw studentsError;

    assert.ok(
        students.some(
            item => item.id === createdStudentId
        )
    );

    console.log('PASS: Provisioned student visible to administrator');


    // ==========================================
    // 12. STUDENT DATA ISOLATION
    // ==========================================

    const {
        data: unauthorizedProfiles,
        error: isolationError,
    } = await student
        .from('profiles')
        .select('id')
        .eq('id', createdStudentId);

    if (isolationError) throw isolationError;

    assert.equal(unauthorizedProfiles.length, 0);

    console.log('PASS: Student profile isolation');


    console.log(
        '\nSUCCESS: All student provisioning integration tests passed.'
    );
}

try {

    await main();

} catch (error) {

    console.error('\nTEST FAILED:', error.message);

    if (error.code) {
        console.error('Error code:', error.code);
    }

    process.exitCode = 1;

} finally {

    console.log('\nTest fixture information:');

    console.log(
        'Test email:',
        `provision-${testId}@mealcheck.example`
    );

    console.log(
        'Created student ID:',
        createdStudentId ?? 'Not confirmed'
    );

    await Promise.allSettled([
        admin.auth.signOut(),
        student.auth.signOut(),
    ]);
}