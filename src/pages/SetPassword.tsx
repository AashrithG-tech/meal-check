import { useEffect, useState, useRef } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import {
    Utensils,
    LockKeyhole,
    Eye,
    EyeOff,
    CheckCircle2,
    AlertCircle,
    Loader2,
    ArrowLeft,
} from 'lucide-react'

import {
    supabase,
    getRecoveryUserId,
    clearRecoveryUserId,
} from '../lib/supabase'

type PageStatus =
    | 'verifying'
    | 'ready'
    | 'invalid'
    | 'success'

// Capture the recovery-link type before the SDK
// removes authentication parameters from the URL.





export default function SetPassword() {

    const navigate = useNavigate()

    const [status, setStatus] =
        useState<PageStatus>('verifying')

    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')

    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] =
        useState(false)

    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')

    const submittingRef = useRef(false)
    const recoveryUserId = useRef<string | null>(null)

    const passwordLongEnough = password.length >= 12

    const passwordsMatch =
        password.length > 0 &&
        password === confirmPassword

    const passwordValid =
        passwordLongEnough && passwordsMatch

    useEffect(() => {

        let active = true

        async function verifyRecoverySession(
            expectedUserId: string
        ) {

            const {
                data: { user },
                error: userError,
            } = await supabase.auth.getUser()

            if (!active) return

            if (
                userError ||
                !user ||
                user.id !== expectedUserId ||
                !user.app_metadata?.mealcheck_provisioning
            ) {
                setStatus('invalid')
                return
            }

            recoveryUserId.current = user.id
            setStatus('ready')
        }

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange(
            (event, session) => {

                if (
                    event === 'PASSWORD_RECOVERY' &&
                    session?.user
                ) {
                    const userId = session.user.id

                    setTimeout(() => {
                        if (active) {
                            void verifyRecoverySession(userId)
                        }
                    }, 0)
                }

                if (event === 'SIGNED_OUT') {
                    recoveryUserId.current = null
                    setStatus(previous =>
                        previous === 'success'
                            ? previous
                            : 'invalid'
                    )
                }
            }
        )

        async function initialize() {

            const {
                data: { session },
                error: sessionError,
            } = await supabase.auth.getSession()

            if (!active) return

            if (sessionError || !session) {
                setStatus('invalid')
                return
            }

            const verifiedRecoveryUserId = getRecoveryUserId()

            if (
                verifiedRecoveryUserId &&
                verifiedRecoveryUserId === session.user.id
            ) {
                await verifyRecoverySession(
                    verifiedRecoveryUserId
                )
            }

        }

        void initialize()

        const timeout = window.setTimeout(() => {

            if (!active) return

            setStatus(previous =>
                previous === 'verifying'
                    ? 'invalid'
                    : previous
            )

        }, 15000)

        return () => {
            active = false
            subscription.unsubscribe()
            window.clearTimeout(timeout)
        }

    }, [])

    async function handleSubmit(event: FormEvent) {

        event.preventDefault()

        if (
            submittingRef.current ||
            status !== 'ready'
        ) return

        setError('')

        if (!passwordLongEnough) {
            setError(
                'Your password must contain at least 12 characters.'
            )
            return
        }

        if (!passwordsMatch) {
            setError('Passwords do not match.')
            return
        }

        submittingRef.current = true
        setSubmitting(true)

        try {

            const {
                data: { user },
                error: userError,
            } = await supabase.auth.getUser()

            if (
                userError ||
                !user ||
                user.id !== recoveryUserId.current
            ) {
                setStatus('invalid')
                return
            }

            const { error: updateError } =
                await supabase.auth.updateUser({
                    password,
                })

            if (updateError) {
                setError(
                    'Unable to update your password. Please request a new setup link if the problem continues.'
                )
                return
            }

            setPassword('')
            setConfirmPassword('')
            setStatus('success')

            recoveryUserId.current = null
            clearRecoveryUserId()

            const { error: signOutError } =
                await supabase.auth.signOut({
                    scope: 'local',
                })

            if (signOutError) {
                setError(
                    'Password updated, but automatic sign-out failed. Please sign out before logging in again.'
                )
            }

        } catch {
            setError(
                'Something went wrong. Please try again.'
            )
        } finally {
            submittingRef.current = false
            setSubmitting(false)
        }
    }

    return (
        <div className="min-h-screen bg-background flex items-center justify-center px-4 py-10">

            <div className="w-full max-w-md">

                {/* Branding */}

                <div className="text-center mb-8">

                    <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">

                        <Utensils
                            size={30}
                            className="text-white"
                        />

                    </div>

                    <h1 className="text-3xl font-bold text-gray-900">
                        MealCheck
                    </h1>

                    <p className="text-sm text-gray-500 mt-2">
                        Smarter meals. Less waste.
                    </p>

                </div>

                <div className="bg-white border border-gray-100 rounded-3xl shadow-xl p-6 sm:p-8">

                    {/* Verification */}

                    {status === 'verifying' && (

                        <div className="text-center py-8">

                            <Loader2 className="w-10 h-10 text-primary animate-spin mx-auto mb-4" />

                            <h2 className="text-xl font-semibold">
                                Verifying your account
                            </h2>

                            <p className="text-sm text-gray-500 mt-2">
                                Please wait while we verify your
                                secure setup link.
                            </p>

                        </div>

                    )}

                    {/* Invalid recovery link */}

                    {status === 'invalid' && (

                        <div className="text-center py-5">

                            <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />

                            <h2 className="text-xl font-bold">
                                Invalid or expired link
                            </h2>

                            <p className="text-sm text-gray-500 mt-3 leading-relaxed">
                                This password setup link is invalid,
                                expired or has already been used.
                                Please contact your hostel administrator
                                to request a new link.
                            </p>

                            <button
                                type="button"
                                onClick={() => navigate('/', {
                                    replace: true,
                                })}
                                className="mt-6 w-full bg-primary text-white rounded-xl py-3 font-semibold"
                            >
                                Return to login
                            </button>

                        </div>

                    )}

                    {/* Password setup form */}

                    {status === 'ready' && (

                        <>

                            <div className="mb-7">

                                <div className="flex items-center gap-2 text-primary mb-3">

                                    <LockKeyhole size={19} />

                                    <span className="text-xs font-semibold uppercase tracking-wider">
                                        Secure account setup
                                    </span>

                                </div>

                                <h2 className="text-2xl font-bold text-gray-900">
                                    Set up your account
                                </h2>

                                <p className="text-sm text-gray-500 mt-2 leading-relaxed">
                                    Welcome to MealCheck! Create a
                                    secure password to get started.
                                </p>

                            </div>

                            <form
                                onSubmit={handleSubmit}
                                className="space-y-5"
                            >

                                <div>

                                    <label
                                        htmlFor="new-password"
                                        className="block text-sm font-medium text-gray-700 mb-2"
                                    >
                                        New password
                                    </label>

                                    <div className="relative">

                                        <input
                                            id="new-password"
                                            type={
                                                showPassword
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            value={password}
                                            onChange={event =>
                                                setPassword(
                                                    event.target.value
                                                )
                                            }
                                            autoComplete="new-password"
                                            placeholder="Enter your password"
                                            required
                                            disabled={submitting}
                                            className="w-full border border-gray-200 rounded-xl px-4 py-3 pr-12 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                        />

                                        <button
                                            type="button"
                                            aria-label={
                                                showPassword
                                                    ? 'Hide password'
                                                    : 'Show password'
                                            }
                                            onClick={() =>
                                                setShowPassword(
                                                    previous => !previous
                                                )
                                            }
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"
                                        >

                                            {showPassword
                                                ? <EyeOff size={18} />
                                                : <Eye size={18} />
                                            }

                                        </button>

                                    </div>

                                </div>

                                <div>

                                    <label
                                        htmlFor="confirm-password"
                                        className="block text-sm font-medium text-gray-700 mb-2"
                                    >
                                        Confirm password
                                    </label>

                                    <div className="relative">

                                        <input
                                            id="confirm-password"
                                            type={
                                                showConfirmPassword
                                                    ? 'text'
                                                    : 'password'
                                            }
                                            value={confirmPassword}
                                            onChange={event =>
                                                setConfirmPassword(
                                                    event.target.value
                                                )
                                            }
                                            autoComplete="new-password"
                                            placeholder="Re-enter your password"
                                            required
                                            disabled={submitting}
                                            className="w-full border border-gray-200 rounded-xl px-4 py-3 pr-12 text-sm outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                                        />

                                        <button
                                            type="button"
                                            aria-label={
                                                showConfirmPassword
                                                    ? 'Hide confirmation password'
                                                    : 'Show confirmation password'
                                            }
                                            onClick={() =>
                                                setShowConfirmPassword(
                                                    previous => !previous
                                                )
                                            }
                                            className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400"
                                        >

                                            {showConfirmPassword
                                                ? <EyeOff size={18} />
                                                : <Eye size={18} />
                                            }

                                        </button>

                                    </div>

                                </div>

                                {/* Password requirements */}

                                <div className="bg-gray-50 rounded-xl p-4 space-y-3">

                                    <p className="text-xs font-semibold text-gray-600">
                                        Password requirements
                                    </p>

                                    <div className={`flex items-center gap-2 text-xs ${
                                        passwordLongEnough
                                            ? 'text-green-600'
                                            : 'text-gray-400'
                                    }`}>

                                        <CheckCircle2 size={16} />

                                        Minimum 12 characters

                                    </div>

                                    <div className={`flex items-center gap-2 text-xs ${
                                        passwordsMatch
                                            ? 'text-green-600'
                                            : 'text-gray-400'
                                    }`}>

                                        <CheckCircle2 size={16} />

                                        Passwords match

                                    </div>

                                </div>

                                {error && (

                                    <div
                                        role="alert"
                                        className="bg-red-50 text-red-600 text-sm rounded-xl p-3"
                                    >
                                        {error}
                                    </div>

                                )}

                                <button
                                    type="submit"
                                    disabled={
                                        !passwordValid || submitting
                                    }
                                    className="w-full bg-primary text-white font-semibold rounded-xl py-3.5 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition"
                                >

                                    {submitting && (
                                        <Loader2
                                            size={18}
                                            className="animate-spin"
                                        />
                                    )}

                                    {submitting
                                        ? 'Setting up your account...'
                                        : 'Activate my account'
                                    }

                                </button>

                            </form>

                        </>

                    )}

                    {/* Successful activation */}

                    {status === 'success' && (

                        <div className="text-center py-5">

                            <div className="w-20 h-20 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-5">

                                <CheckCircle2
                                    size={44}
                                    className="text-green-600"
                                />

                            </div>

                            <h2 className="text-2xl font-bold text-gray-900">
                                Password created!
                            </h2>

                            <p className="text-sm text-gray-500 mt-3 leading-relaxed">
                                Your password has been successfully
                                updated. You can now sign in using
                                your registered account.
                            </p>

                            {error && (
                                <p
                                    role="alert"
                                    className="text-sm text-red-600 mt-3"
                                >
                                    {error}
                                </p>
                            )}

                            <button
                                type="button"
                                onClick={() => navigate('/', {
                                    replace: true,
                                })}
                                className="w-full bg-primary text-white font-semibold rounded-xl py-3.5 mt-7 flex items-center justify-center gap-2"
                            >

                                <ArrowLeft size={17} />

                                Continue to login

                            </button>

                        </div>

                    )}

                </div>

                <p className="text-xs text-center text-gray-400 mt-6">
                    MealCheck · Secure hostel meal management
                </p>

            </div>

        </div>
    )
}