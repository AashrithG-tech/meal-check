import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const url = 'http://127.0.0.1:54321';

const key = process.env.LOCAL_SUPABASE_KEY;
const password = process.env.LOCAL_ACTIVATED_STUDENT_PASSWORD;

const email =
    'provision-7caed08f-8f28-48eb-a640-ee51354a79e9@mealcheck.example';

const expectedId =
    'ac8d9adb-2e80-4301-9ed0-7ce6ef6164e3';

if (!key || !password) {
    throw new Error('Missing test environment variables');
}

const client = createClient(url, key, {
    auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
    },
    realtime: {
        transport: WebSocket,
    },
});

async function main() {

    // 1. Verify incorrect passwords are rejected.

    const { error: invalidError } =
        await client.auth.signInWithPassword({
            email,
            password: crypto.randomUUID(),
        });

    assert.ok(invalidError);

    console.log('PASS: Incorrect password rejected');


    // 2. Authenticate using the newly created password.

    const { data, error } =
        await client.auth.signInWithPassword({
            email,
            password,
        });

    if (error) throw error;

    assert.ok(data.session);
    assert.equal(data.user.id, expectedId);

    console.log('PASS: Newly created password works');


    // 3. Verify authenticated identity.

    const {
        data: { user },
        error: userError,
    } = await client.auth.getUser();

    if (userError) throw userError;

    assert.equal(user.id, expectedId);

    console.log('PASS: Correct student identity verified');


    // 4. Verify the linked student profile.

    const {
        data: profile,
        error: profileError,
    } = await client
        .from('profiles')
        .select(
            'id, name, role, student_id, institution_id, hostel_id, is_active'
        )
        .eq('id', expectedId)
        .single();

    if (profileError) throw profileError;

    assert.equal(profile.id, expectedId);
    assert.equal(profile.role, 'student');
    assert.equal(profile.is_active, true);
    assert.ok(profile.institution_id);
    assert.ok(profile.hostel_id);

    console.log('PASS: Student profile correctly linked');


    // 5. Verify administrator privileges are denied.

    const {
        data: isAdmin,
        error: adminError,
    } = await client.rpc('is_admin');

    if (adminError) throw adminError;

    assert.equal(isAdmin, false);

    console.log('PASS: Administrator privileges denied');


    // 6. Verify access to the assigned hostel meal engine.

    const {
        data: meals,
        error: mealError,
    } = await client.rpc('get_hostel_meal_state', {
        p_hostel_id: profile.hostel_id,
    });

    if (mealError) throw mealError;

    assert.ok(Array.isArray(meals));
    assert.equal(meals.length, 3);

    console.log('PASS: Assigned hostel meal engine accessible');


    console.log('\nStudent:', profile.name);
    console.log('Registration:', profile.student_id);
    console.log('Role:', profile.role);

    console.log(
        '\nSUCCESS: Student authentication tests passed.'
    );
}

try {

    await main();

} catch (error) {

    console.error('TEST FAILED:', error.message);

    process.exitCode = 1;

} finally {

    await client.auth.signOut();
}