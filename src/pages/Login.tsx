import { useState, useRef } from 'react'
import type { FormEvent } from 'react'

import {
    Eye,
    EyeOff,
    GraduationCap,
    ChefHat,
    Loader2,
    AlertCircle,
    Mail,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import { supabase } from '../lib/supabase'

type Role = 'student' | 'admin'

export default function Login() {

    const navigate = useNavigate()

    const [role, setRole] = useState<Role>('student')
    const [identifier, setIdentifier] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    const submittingRef = useRef(false)

    function changeRole(newRole: Role) {

        if (submittingRef.current) return

        setRole(newRole)
        setIdentifier('')
        setPassword('')
        setError('')
        setShowPassword(false)
    }

    async function handleLogin(
        e: FormEvent<HTMLFormElement>
    ) {

        e.preventDefault()

        if (submittingRef.current) return

        setError('')

        const email = identifier.trim().toLowerCase()

        if (!email || !password) {
            setError('Please enter your email and password.')
            return
        }

        submittingRef.current = true
        setLoading(true)

        let authenticated = false

        try {

            // Authenticate using actual registered credentials.

            const { data, error: authError } =
                await supabase.auth.signInWithPassword({
                    email,
                    password,
                })

            if (authError || !data.user || !data.session) {

                setError(
                    'Invalid email or password. Please try again.'
                )

                return
            }

            authenticated = true

            // Fetch the authenticated user's real profile.

            const {
                data: profile,
                error: profileError,
            } = await supabase
                .from('profiles')
                .select('id, role, is_active, institution_id, hostel_id')
                .eq('id', data.user.id)
                .single()

            if (profileError || !profile) {

                setError(
                    'Your account profile could not be verified. Please contact your administrator.'
                )

                return
            }

            // Reject inactive accounts.

            if (!profile.is_active) {

                setError(
                    'Your account is inactive. Please contact your hostel administrator.'
                )

                return
            }

            // Ensure the selected role matches the actual role.

            if (profile.role !== role) {

                setError(
                    role === 'student'
                        ? 'Please use the Mess Admin login.'
                        : 'Please use the Student login.'
                )

                return
            }

            // Verify institution membership.

            if (!profile.institution_id) {

                setError(
                    'Your institution has not been assigned. Please contact your administrator.'
                )

                return
            }

            // Students must belong to a hostel.

            if (role === 'student' && !profile.hostel_id) {

                setError(
                    'Your hostel has not been assigned. Please contact your administrator.'
                )

                return
            }

            // Verify active institution access.

            const {
                data: institutionId,
                error: institutionError,
            } = await supabase.rpc(
                'current_institution_id'
            )

            if (
                institutionError ||
                institutionId !== profile.institution_id
            ) {

                setError(
                    'Your institution is currently unavailable.'
                )

                return
            }

            if (role === 'student') {

                const {
                    data: hostelId,
                    error: hostelError,
                } = await supabase.rpc(
                    'current_hostel_id'
                )

                if (
                    hostelError ||
                    hostelId !== profile.hostel_id
                ) {

                    setError(
                        'Your hostel is currently unavailable.'
                    )

                    return
                }
            }

            // Navigate using the verified account role.

            authenticated = false

            setPassword('')

            navigate(
                profile.role === 'student'
                    ? '/student'
                    : '/admin',
                { replace: true }
            )

        } catch {

            setError(
                'Unable to sign in. Please check your connection and try again.'
            )

        } finally {

            // Remove sessions created during rejected login attempts.

            try {

                if (authenticated) {

                    const { error: signOutError } =
                        await supabase.auth.signOut({
                            scope: 'local',
                        })

                    if (signOutError) {
                        setError(
                            'Login rejected, but the session could not be cleared. Please reload and sign out before continuing.'
                        )
                    }
                }

            } catch {

                setError(
                    'Unable to clear the rejected session. Please reload and sign out.'
                )

            } finally {

                sessionStorage.removeItem('mealcheck-role')

                submittingRef.current = false

                setLoading(false)
            }
        }
    }

    return (

        <div className="min-h-screen bg-background flex items-center justify-center p-5">

            <div className="w-full max-w-md bg-white rounded-3xl border border-gray-100 shadow-sm p-8">

                {/* Branding */}

                <div className="flex flex-col items-center text-center mb-8">

                    <Logo size="lg" />

                    <h1 className="text-2xl font-bold mt-5">

                        {role === 'student'
                            ? 'Student Login'
                            : 'Admin Login'}

                    </h1>

                    <p className="text-sm text-gray-500 mt-2">

                        Welcome to MealCheck.
                        Smarter dining, less waste.

                    </p>

                </div>

                {/* Role selection */}

                <div className="grid grid-cols-2 gap-2 bg-gray-100 rounded-xl p-1 mb-7">

                    <button
                        type="button"
                        disabled={loading}
                        aria-pressed={role === 'student'}
                        onClick={() => changeRole('student')}
                        className={`flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-medium cursor-pointer transition disabled:opacity-60 ${
                            role === 'student'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-gray-500'
                        }`}
                    >

                        <GraduationCap size={18} />

                        Student

                    </button>

                    <button
                        type="button"
                        disabled={loading}
                        aria-pressed={role === 'admin'}
                        onClick={() => changeRole('admin')}
                        className={`flex items-center justify-center gap-2 py-3 rounded-lg text-sm font-medium cursor-pointer transition disabled:opacity-60 ${
                            role === 'admin'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-gray-500'
                        }`}
                    >

                        <ChefHat size={18} />

                        Mess Admin

                    </button>

                </div>

                {/* Login form */}

                <form
                    onSubmit={handleLogin}
                    className="space-y-5"
                >

                    <div>

                        <label
                            htmlFor="login-email"
                            className="text-xs font-semibold text-gray-500 uppercase"
                        >

                            Registered email address

                        </label>

                        <div className="relative mt-2">

                            <Mail
                                size={18}
                                className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
                            />

                            <input
                                id="login-email"
                                type="email"
                                required
                                disabled={loading}
                                value={identifier}
                                onChange={e =>
                                    setIdentifier(e.target.value)
                                }
                                autoComplete="username"
                                autoCapitalize="none"
                                spellCheck={false}
                                placeholder="Enter your registered email"
                                className="w-full pl-11 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:border-primary disabled:opacity-60"
                            />

                        </div>

                    </div>

                    {/* Password */}

                    <div>

                        <label
                            htmlFor="login-password"
                            className="text-xs font-semibold text-gray-500 uppercase"
                        >

                            Password

                        </label>

                        <div className="relative mt-2">

                            <input
                                id="login-password"
                                type={
                                    showPassword
                                        ? 'text'
                                        : 'password'
                                }
                                required
                                disabled={loading}
                                value={password}
                                onChange={e =>
                                    setPassword(e.target.value)
                                }
                                autoComplete="current-password"
                                placeholder="Enter your password"
                                className="w-full px-4 py-3 pr-12 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:border-primary disabled:opacity-60"
                            />

                            <button
                                type="button"
                                disabled={loading}
                                aria-label={
                                    showPassword
                                        ? 'Hide password'
                                        : 'Show password'
                                }
                                onClick={() =>
                                    setShowPassword(previous => !previous)
                                }
                                className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 cursor-pointer"
                            >

                                {showPassword
                                    ? <EyeOff size={18} />
                                    : <Eye size={18} />
                                }

                            </button>

                        </div>

                    </div>

                    {/* Authentication error */}

                    {error && (

                        <div
                            role="alert"
                            className="flex items-start gap-2 text-sm text-red-600 bg-red-50 p-3 rounded-xl"
                        >

                            <AlertCircle
                                size={18}
                                className="shrink-0 mt-0.5"
                            />

                            <span>{error}</span>

                        </div>

                    )}

                    {/* Submit button */}

                    <button
                        type="submit"
                        disabled={
                            loading ||
                            !identifier.trim() ||
                            !password
                        }
                        className="w-full bg-primary text-white font-semibold py-3 rounded-xl hover:opacity-90 transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >

                        {loading && (

                            <Loader2
                                size={18}
                                className="animate-spin"
                            />

                        )}

                        {loading
                            ? 'Signing in...'
                            : 'Sign In'}

                    </button>

                </form>

                {/* Account assistance */}

                <div className="mt-6 p-4 rounded-xl bg-green-50 text-xs text-green-800">

                    <p className="font-semibold mb-2">

                        {role === 'student'
                            ? 'New to MealCheck?'
                            : 'Administrator access'}

                    </p>

                    <p className="leading-relaxed">

                        {role === 'student'
                            ? 'Your hostel administrator will register your account. Use the password setup email to create your password before signing in.'
                            : 'Sign in using your institution-issued administrator account. Contact your institution if you need assistance.'
                        }

                    </p>

                </div>

                <p className="text-center text-xs text-gray-400 mt-6">

                    MealCheck © 2026

                    <br />

                    Sustainable Hostel Dining

                </p>

            </div>

        </div>
    )
}