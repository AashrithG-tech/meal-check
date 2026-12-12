import {
    createContext,
    useContext,
    useEffect,
    useState,
} from 'react'

import type { ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'

import { supabase } from '../lib/supabase'

interface Profile {
    id: string
    name: string
    student_id: string | null
    role: 'student' | 'admin'
    room: string | null
    block: string | null
    is_active: boolean
    institution_id: string | null
    hostel_id: string | null
}

interface AuthContextType {
    user: User | null
    profile: Profile | null
    loading: boolean
    logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(
    undefined
)

const AUTH_CHECK_INTERVAL = 15000


export function AuthProvider({
                                 children,
                             }: {
    children: ReactNode
}) {

    const [user, setUser] =
        useState<User | null>(null)

    const [profile, setProfile] =
        useState<Profile | null>(null)

    const [loading, setLoading] =
        useState(true)

    const [authorizationError, setAuthorizationError] =
        useState('')


    useEffect(() => {

        let active = true

        let requestId = 0

        let currentUserId: string | null = null

        let checking = false

        let verified = false

        let blockedUserId: string | null = null

        let pendingCheck = false

        let timer: ReturnType<typeof setTimeout>


        // Verify the authenticated account against
        // authoritative database membership rules.

        async function verifyAccount() {

            if (
                !active ||
                !currentUserId ||
                blockedUserId === currentUserId
            ) {

                return

            }

            if (checking) {

                pendingCheck = true

                return

            }


            checking = true

            const identity = currentUserId

            const currentRequest = ++requestId


            function isCurrentRequest() {

                return (
                    active &&
                    currentRequest === requestId &&
                    currentUserId === identity
                )

            }


            async function denyAccess(message: string) {

                if (!isCurrentRequest()) return

                blockedUserId = identity

                verified = false

                setProfile(null)

                setUser(null)

                setLoading(false)

                setAuthorizationError(message)

                sessionStorage.removeItem('mealcheck-role')


                // End the affected browser session.

                try {

                    const { error } =
                        await supabase.auth.signOut({
                            scope: 'local',
                        })

                    if (error) {

                        console.warn(
                            'Local session cleanup:',
                            error.message
                        )

                    }

                } catch (error) {

                    console.warn(
                        'Session cleanup failed:',
                        error
                    )

                }

            }


            try {

                // 1. Retrieve the authenticated profile.

                const {
                    data: account,
                    error: profileError,
                } = await supabase
                    .from('profiles')
                    .select(`
                        id,
                        name,
                        student_id,
                        role,
                        room,
                        block,
                        is_active,
                        institution_id,
                        hostel_id
                    `)
                    .eq('id', identity)
                    .maybeSingle()


                if (!isCurrentRequest()) return

                if (profileError) throw profileError


                // 2. Verify account existence and status.

                if (
                    !account ||
                    account.id !== identity ||
                    account.is_active !== true
                ) {

                    await denyAccess(
                        'Your MealCheck account is inactive or unavailable. Contact your hostel administrator.'
                    )

                    return

                }


                if (
                    account.role !== 'student' &&
                    account.role !== 'admin'
                ) {

                    await denyAccess(
                        'This account does not have a valid MealCheck role.'
                    )

                    return

                }


                // 3. Verify authoritative institution
                // and hostel membership.

                const [
                    institutionResult,
                    hostelResult,
                ] = await Promise.all([

                    supabase.rpc(
                        'current_institution_id'
                    ),

                    account.role === 'student'
                        ? supabase.rpc(
                            'current_hostel_id'
                        )
                        : Promise.resolve({
                            data: null,
                            error: null,
                        }),

                ])


                if (!isCurrentRequest()) return

                if (institutionResult.error) {

                    throw institutionResult.error

                }

                if (hostelResult.error) {

                    throw hostelResult.error

                }


                if (
                    !institutionResult.data ||
                    institutionResult.data !==
                    account.institution_id
                ) {

                    await denyAccess(
                        'Your institution membership is inactive or unavailable.'
                    )

                    return

                }


                // Administrators operate at institution
                // level. Students require an active hostel.

                if (
                    account.role === 'student' &&
                    (
                        !hostelResult.data ||
                        hostelResult.data !== account.hostel_id
                    )
                ) {

                    await denyAccess(
                        'Your hostel membership is inactive or unavailable. Contact your administrator.'
                    )

                    return

                }


                // 4. Authorization confirmed.

                verified = true

                setProfile(previous => {

                    // Avoid unnecessary profile updates.

                    if (
                        previous &&
                        JSON.stringify(previous) ===
                        JSON.stringify(account)
                    ) {

                        return previous

                    }

                    return account as Profile

                })

                setAuthorizationError('')

                setLoading(false)


            } catch (error) {

                if (!isCurrentRequest()) return

                console.error(
                    'Account authorization check failed:',
                    error
                )


                // Network failures are not proof that
                // the account has been deactivated.
                // Suspend protected application access
                // and allow the next check to recover.

                verified = false

                setProfile(null)

                setLoading(true)

                setAuthorizationError(
                    'Unable to verify your account. Check your connection. Retrying automatically...'
                )


            } finally {

                checking = false

                if (
                    active &&
                    pendingCheck
                ) {

                    pendingCheck = false

                    scheduleVerification()

                }

            }

        }


        // Run authorization outside the Supabase
        // authentication event callback.

        function scheduleVerification() {

            if (!active) return

            clearTimeout(timer)

            timer = setTimeout(() => {

                void verifyAccount()

            }, 0)

        }


        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange(
            (event, session) => {

                if (!active) return

                const nextUser =
                    session?.user ?? null

                const nextUserId =
                    nextUser?.id ?? null


                if (!nextUser) {

                    requestId++

                    currentUserId = null

                    verified = false

                    blockedUserId = null

                    pendingCheck = false

                    clearTimeout(timer)

                    setUser(null)

                    setProfile(null)

                    setLoading(false)

                    return

                }


                const identityChanged =
                    currentUserId !== nextUserId


                if (identityChanged) {

                    requestId++

                    verified = false

                    blockedUserId = null

                    currentUserId = nextUserId

                    setProfile(null)

                    setAuthorizationError('')

                    setLoading(true)

                }


                if (blockedUserId === nextUserId) {

                    return

                }


                setUser(nextUser)


                // Do not clear a verified profile during
                // routine token refresh events.

                if (
                    identityChanged ||
                    !verified ||
                    event === 'TOKEN_REFRESHED' ||
                    event === 'USER_UPDATED' ||
                    event === 'SIGNED_IN'
                ) {

                    scheduleVerification()

                }

            }
        )


        // Periodically validate active account access.

        const interval = window.setInterval(() => {

            if (
                document.visibilityState === 'visible'
            ) {

                scheduleVerification()

            }

        }, AUTH_CHECK_INTERVAL)


        function handleVisibilityChange() {

            if (
                document.visibilityState === 'visible'
            ) {

                scheduleVerification()

            }

        }


        function handleConnectionRestored() {

            scheduleVerification()

        }


        document.addEventListener(
            'visibilitychange',
            handleVisibilityChange
        )

        window.addEventListener(
            'focus',
            scheduleVerification
        )

        window.addEventListener(
            'online',
            handleConnectionRestored
        )


        return () => {

            active = false

            requestId++

            clearTimeout(timer)

            window.clearInterval(interval)

            subscription.unsubscribe()

            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange
            )

            window.removeEventListener(
                'focus',
                scheduleVerification
            )

            window.removeEventListener(
                'online',
                handleConnectionRestored
            )

        }

    }, [])


    async function logout() {

        const { error } =
            await supabase.auth.signOut({
                scope: 'local',
            })

        setUser(null)

        setProfile(null)

        setLoading(false)

        setAuthorizationError('')

        sessionStorage.removeItem('mealcheck-role')

        if (error) throw error

    }


    return (

        <AuthContext.Provider
            value={{
                user,
                profile,
                loading,
                logout,
            }}
        >

            {authorizationError && (

                <div
                    role="alert"
                    className="bg-red-50 border-b border-red-200 text-red-700 text-sm p-3 text-center"
                >

                    {authorizationError}

                </div>

            )}

            {children}

        </AuthContext.Provider>

    )

}


export function useAuth() {

    const context = useContext(AuthContext)

    if (!context) {

        throw new Error(
            'useAuth must be used inside AuthProvider'
        )

    }

    return context

}