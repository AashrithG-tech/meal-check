
import { useState } from 'react'
import type { FormEvent } from 'react'
import {
    Eye,
    EyeOff,
    GraduationCap,
    ChefHat,
    Loader2,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import { supabase } from '../lib/supabase'

export default function Login() {
    const navigate = useNavigate()

    const [role, setRole] =
        useState<'student' | 'admin'>('student')

    const [identifier, setIdentifier] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    async function handleLogin(
        e: FormEvent<HTMLFormElement>
    ) {
        e.preventDefault()
        setError('')
        setLoading(true)

        try {
            const normalizedId =
                identifier.trim().toLowerCase()

            const email =
                role === 'student' &&
                normalizedId === 'mc-2024-098'
                    ? 'student@mealcheck.example'
                    : role === 'admin' &&
                    normalizedId === 'admin'
                        ? 'admin@mealcheck.example'
                        : normalizedId

            const { data, error: authError } =
                await supabase.auth.signInWithPassword({
                    email,
                    password,
                })

            if (authError || !data.user) {
                setError(
                    'Invalid credentials. Please try again.'
                )
                return
            }

            const {
                data: profile,
                error: profileError,
            } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', data.user.id)
                .single()

            if (
                profileError ||
                !profile ||
                profile.role !== role
            ) {
                await supabase.auth.signOut()

                setError(
                    'You are not authorised for this role.'
                )
                return
            }

            sessionStorage.setItem(
                'mealcheck-role',
                role
            )

            navigate(
                role === 'student'
                    ? '/student'
                    : '/admin',
                { replace: true }
            )

        } catch (err) {
            console.error(err)

            setError(
                'Something went wrong. Please try again.'
            )
        } finally {
            setLoading(false)
        }
    }

    function changeRole(
        newRole: 'student' | 'admin'
    ) {
        setRole(newRole)
        setIdentifier('')
        setPassword('')
        setError('')
    }

    return (
        <div className="min-h-screen bg-background flex
        items-center justify-center p-5">

            <div className="w-full max-w-md bg-white
            rounded-3xl border border-gray-100
            shadow-sm p-8">

                <div className="flex flex-col items-center
                text-center mb-8">

                    <Logo size="lg" />

                    <h1 className="text-2xl font-bold mt-5">
                        {role === 'student'
                            ? 'Student Login'
                            : 'Admin Login'}
                    </h1>

                    <p className="text-sm text-gray-500 mt-2">
                        Welcome to Meal Check.
                        Smarter dining, less waste.
                    </p>
                </div>

                {/* Role Selection */}

                <div className="grid grid-cols-2 gap-2
                bg-gray-100 rounded-xl p-1 mb-7">

                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => changeRole('student')}
                        className={`flex items-center justify-center
                        gap-2 py-3 rounded-lg text-sm font-medium
                        cursor-pointer disabled:opacity-50 ${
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
                        onClick={() => changeRole('admin')}
                        className={`flex items-center justify-center
                        gap-2 py-3 rounded-lg text-sm font-medium
                        cursor-pointer disabled:opacity-50 ${
                            role === 'admin'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-gray-500'
                        }`}
                    >
                        <ChefHat size={18} />
                        Mess Admin
                    </button>
                </div>

                {/* Login Form */}

                <form
                    onSubmit={handleLogin}
                    className="space-y-5"
                >
                    <div>
                        <label className="text-xs font-semibold
                        text-gray-500 uppercase">
                            {role === 'student'
                                ? 'Roll Number / ID'
                                : 'Admin Username'}
                        </label>

                        <input
                            type="text"
                            required
                            disabled={loading}
                            value={identifier}
                            autoComplete="username"
                            onChange={e =>
                                setIdentifier(e.target.value)
                            }
                            placeholder={
                                role === 'student'
                                    ? 'MC-2024-098'
                                    : 'admin'
                            }
                            className="w-full mt-2 px-4 py-3
                            bg-gray-50 border border-gray-200
                            rounded-xl outline-none
                            focus:border-primary"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-semibold
                        text-gray-500 uppercase">
                            Password
                        </label>

                        <div className="relative mt-2">

                            <input
                                type={
                                    showPassword
                                        ? 'text'
                                        : 'password'
                                }
                                required
                                disabled={loading}
                                autoComplete="current-password"
                                value={password}
                                onChange={e =>
                                    setPassword(e.target.value)
                                }
                                placeholder="Enter your password"
                                className="w-full px-4 py-3 pr-12
                                bg-gray-50 border border-gray-200
                                rounded-xl outline-none
                                focus:border-primary"
                            />

                            <button
                                type="button"
                                aria-label={
                                    showPassword
                                        ? 'Hide password'
                                        : 'Show password'
                                }
                                onClick={() =>
                                    setShowPassword(!showPassword)
                                }
                                className="absolute right-4 top-1/2
                                -translate-y-1/2 text-gray-400
                                cursor-pointer"
                            >
                                {showPassword
                                    ? <EyeOff size={18} />
                                    : <Eye size={18} />}
                            </button>
                        </div>
                    </div>

                    {/* Error Message */}

                    {error && (
                        <p
                            role="alert"
                            className="text-sm text-red-600
                            bg-red-50 p-3 rounded-lg"
                        >
                            {error}
                        </p>
                    )}

                    {/* Sign In Button */}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-primary text-white
                        font-semibold py-3 rounded-xl
                        hover:opacity-90 transition cursor-pointer
                        disabled:opacity-50 flex items-center
                        justify-center gap-2"
                    >
                        {loading ? (
                            <>
                                <Loader2
                                    size={18}
                                    className="animate-spin"
                                />
                                Signing in...
                            </>
                        ) : (
                            'Sign In'
                        )}
                    </button>

                </form>

                {/* Authentication Information */}

                <div className="mt-6 p-4 rounded-xl
                bg-green-50 text-xs text-green-800">

                    <p className="font-semibold mb-2">
                        MealCheck Account
                    </p>

                    <p>
                        Sign in using your registered
                        MealCheck credentials.
                    </p>

                    <p className="mt-2">
                        ID: {role === 'student'
                        ? 'MC-2024-098'
                        : 'admin'}
                    </p>

                </div>

                <p className="text-center text-xs
                text-gray-400 mt-6">
                    Meal Check © 2026
                    <br />
                    Sustainable Hostel Dining
                </p>

            </div>
        </div>
    )
}
