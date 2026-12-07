
import { useEffect, useState } from 'react'

import {
    ArrowLeft,
    UserRound,
    Building2,
    GraduationCap,
    LogOut,
    Leaf,
    CheckCircle2,
    TrendingUp,
    Star,
    Loader2,
    CalendarDays,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useMealHistory } from '../../hooks/useMealHistory'
import { calculateHistoryStats } from '../../lib/history'
import { supabase } from '../../lib/supabase'

interface StudentProfile {
    name: string
    student_id: string | null
    room: string | null
    block: string | null
}

export default function Profile() {
    const navigate = useNavigate()

    const { user, logout: signOut } = useAuth()

    const studentId = user?.id

    const {
        records,
        loading,
        error,
        refresh,
    } = useMealHistory()

    const [studentProfile, setStudentProfile] =
        useState<StudentProfile | null>(null)

    const [profileLoading, setProfileLoading] =
        useState(true)

    const [profileError, setProfileError] =
        useState('')

    const [loggingOut, setLoggingOut] =
        useState(false)

    const stats = calculateHistoryStats(records)

    useEffect(() => {
        let active = true

        setStudentProfile(null)
        setProfileLoading(true)
        setProfileError('')

        async function loadProfile() {
            if (!studentId) {
                if (active) setProfileLoading(false)
                return
            }

            try {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('name, student_id, room, block')
                    .eq('id', studentId)
                    .single()

                if (error) throw error

                if (active) {
                    setStudentProfile(data)
                }

            } catch (error) {
                console.error(
                    'Profile loading failed:',
                    error
                )

                if (active) {
                    setProfileError(
                        'Unable to load your profile details.'
                    )
                }
            } finally {
                if (active) {
                    setProfileLoading(false)
                }
            }
        }

        void loadProfile()

        return () => {
            active = false
        }
    }, [studentId])

    async function logout() {
        if (loggingOut) return

        setLoggingOut(true)

        try {
            await signOut()
            navigate('/', { replace: true })

        } catch (error) {
            console.error(error)

            alert(
                'Unable to log out. Please try again.'
            )
        } finally {
            setLoggingOut(false)
        }
    }

    const statCards = [
        {
            label: 'Meals Declared Skipped',
            value: stats.skipped,
            Icon: Leaf,
            color: 'text-primary',
        },
        {
            label: 'Meals Attended',
            value: stats.attended,
            Icon: CheckCircle2,
            color: 'text-blue-500',
        },
        {
            label: 'Attendance Rate',
            value: stats.attendanceRate === null
                ? '—'
                : `${stats.attendanceRate}%`,
            Icon: TrendingUp,
            color: 'text-purple-600',
        },
        {
            label: 'Average Rating Given',
            value: stats.averageRating === null
                ? '—'
                : `${stats.averageRating.toFixed(1)}/5`,
            Icon: Star,
            color: 'text-amber-500',
        },
    ]

    const hostelDetails = studentProfile
        ? [
        studentProfile.block,
        studentProfile.room
            ? `Room ${studentProfile.room}`
            : null,
    ].filter(Boolean).join(' · ') || 'Not assigned'
        : '—'

    return (
        <div className="min-h-screen bg-background p-5">

            <main className="max-w-lg mx-auto space-y-5">

                <button
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2
                    text-gray-500 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <h1 className="text-2xl font-bold">
                    Student Profile
                </h1>

                <div className="bg-white border border-gray-200
                rounded-2xl p-6 flex items-center gap-4">

                    <div className="w-16 h-16 rounded-full
                    bg-green-100 text-primary flex shrink-0
                    items-center justify-center">

                        <UserRound size={32} />

                    </div>

                    {profileLoading ? (

                        <Loader2
                            className="animate-spin text-primary"
                        />

                    ) : (

                        <div>

                            <h2 className="text-xl font-bold">
                                {studentProfile?.name || 'Student'}
                            </h2>

                            <p className="text-sm text-gray-500">
                                {studentProfile?.student_id || '—'}
                            </p>

                            <p className="text-xs text-gray-400 mt-1">
                                {hostelDetails}
                            </p>

                            {profileError && (
                                <p className="text-xs text-red-600 mt-2">
                                    {profileError}
                                </p>
                            )}

                        </div>

                    )}

                </div>

                <div>

                    <h2 className="font-bold text-lg">
                        Last 90 Days Meal Statistics
                    </h2>

                    <p className="text-xs text-gray-500 mt-1">
                        Based on your saved MealCheck records.
                    </p>

                </div>

                {loading ? (

                    <div className="bg-white border
                    border-gray-200 rounded-2xl p-8
                    flex justify-center items-center gap-3">

                        <Loader2
                            className="animate-spin text-primary"
                        />

                        <p className="text-sm text-gray-500">
                            Loading statistics...
                        </p>

                    </div>

                ) : error ? (

                    <div className="bg-red-50 border
                    border-red-200 rounded-2xl p-4">

                        <p className="text-sm text-red-600">
                            {error}
                        </p>

                        <button
                            onClick={refresh}
                            className="text-red-700 font-semibold
                            text-sm mt-3 cursor-pointer"
                        >
                            Try Again
                        </button>

                    </div>

                ) : (

                    <div className="grid grid-cols-2 gap-4">

                        {statCards.map(
                            ({ label, value, Icon, color }) => (

                                <div
                                    key={label}
                                    className="bg-white border
                                    border-gray-200 rounded-2xl p-5"
                                >

                                    <Icon className={color} />

                                    <p className={`text-3xl
                                    font-bold mt-3 ${color}`}>
                                        {value}
                                    </p>

                                    <p className="text-xs
                                    text-gray-500 mt-1">
                                        {label}
                                    </p>

                                </div>
                            )
                        )}

                    </div>

                )}

                <div className="bg-white border border-gray-200
                rounded-2xl p-5 space-y-5">

                    <h3 className="font-bold">
                        Hostel Information
                    </h3>

                    <div className="flex items-center gap-3">

                        <GraduationCap
                            className="text-gray-400 shrink-0"
                        />

                        <div>

                            <p className="text-xs text-gray-500">
                                Demo Institution
                            </p>

                            <p className="font-medium">
                                Sir M. Visvesvaraya Institute of Technology
                            </p>

                        </div>

                    </div>

                    <div className="flex items-center gap-3">

                        <Building2 className="text-gray-400" />

                        <div>

                            <p className="text-xs text-gray-500">
                                Hostel
                            </p>

                            <p className="font-medium">
                                {hostelDetails}
                            </p>

                        </div>

                    </div>

                </div>

                <button
                    onClick={() => navigate('/student/history')}
                    className="w-full flex items-center
                    justify-center gap-2 bg-white
                    border border-gray-200 rounded-xl py-3
                    text-primary font-semibold cursor-pointer"
                >
                    <CalendarDays size={18} />
                    View Dining History
                </button>

                <button
                    onClick={logout}
                    disabled={loggingOut}
                    className="w-full flex items-center
                    justify-center gap-2 border border-red-300
                    text-red-600 rounded-xl py-3
                    hover:bg-red-50 cursor-pointer
                    disabled:opacity-50"
                >
                    {loggingOut ? (
                        <Loader2
                            size={18}
                            className="animate-spin"
                        />
                    ) : (
                        <LogOut size={18} />
                    )}

                    {loggingOut
                        ? 'Signing Out...'
                        : 'Sign Out of Portal'}

                </button>

                <p className="text-center text-xs text-gray-400">
                    MealCheck · Development Preview
                </p>

            </main>

        </div>
    )
}
