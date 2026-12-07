import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase environment variables')
}

export const supabase = createClient(
    supabaseUrl,
    supabaseKey
)

let recoveryUserId: string | null = null

supabase.auth.onAuthStateChange((event, session) => {

    if (event === 'PASSWORD_RECOVERY') {
        recoveryUserId = session?.user.id ?? null
    }

    if (
        event === 'SIGNED_OUT' ||
        (recoveryUserId && session?.user.id !== recoveryUserId)
    ) {
        recoveryUserId = null
    }

})

export function getRecoveryUserId() {
    return recoveryUserId
}

export function clearRecoveryUserId() {
    recoveryUserId = null
}