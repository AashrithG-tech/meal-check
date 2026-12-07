import { useState, useRef } from 'react'

import {
    ArrowLeft,
    CheckCircle2,
    ShieldCheck,
    AlertCircle,
    Loader2,
    Utensils,
    Clock,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import { meals } from '../../data/meals'
import { useMeals } from '../../context/MealContext'
import { useAuth } from '../../context/AuthContext'

export default function CheckIn() {

    const navigate = useNavigate()

    const { profile } = useAuth()

    const {
        responses,
        schedules,
        ready,
        checkIn,
        isAttendanceOpen,
    } = useMeals()

    const [selectedSessionId, setSelectedSessionId] =
        useState('')

    const [successfulMeal, setSuccessfulMeal] =
        useState<string | null>(null)

    const [submitting, setSubmitting] =
        useState(false)

    const [error, setError] = useState('')

    const submittingRef = useRef(false)

    const studentName =
        profile?.name || 'Student'

    const studentRegistration =
        profile?.student_id || 'Not assigned'

    const eligibleMeals = ready
        ? meals.flatMap(meal => {

            const schedule = schedules[meal.id]

            const response = responses.find(
                row => row.mealId === meal.id
            )

            if (
                !schedule ||
                !isAttendanceOpen(meal.id) ||
                response?.status !== 'eating' ||
                response.checkedIn
            ) {
                return []
            }

            return [{
                ...meal,
                sessionId: schedule.session_id,
                serviceEnd: schedule.service_end,
            }]
        })
        : []

    const selectedMeal = eligibleMeals.find(
        meal => meal.sessionId === selectedSessionId
    )

    function formatTime(value: string) {

        const [hour, minute] = value
            .split(':')
            .map(Number)

        if (
            !Number.isFinite(hour) ||
            !Number.isFinite(minute)
        ) {
            return value
        }

        return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${
            hour >= 12 ? 'PM' : 'AM'
        }`
    }

    async function handleCheckIn() {

        if (
            submittingRef.current ||
            !ready ||
            !selectedMeal
        ) return

        setError('')
        setSubmitting(true)

        submittingRef.current = true

        try {

            // Only report success after the database
            // accepts the attendance request.

            const recorded = await checkIn(
                selectedMeal.id
            )

            if (!recorded) {

                setError(
                    'Check-in could not be completed. Your meal may no longer be eligible for attendance.'
                )

                return
            }

            setSuccessfulMeal(selectedMeal.type)
            setSelectedSessionId('')

        } catch {

            setError(
                'Unable to record attendance. Please try again.'
            )

        } finally {

            submittingRef.current = false
            setSubmitting(false)

        }
    }

    return (

        <div className="min-h-screen bg-background p-5">

            <div className="max-w-md mx-auto">

                <button
                    onClick={() => navigate('/student')}
                    disabled={submitting}
                    className="flex items-center gap-2 text-gray-500 mb-6 cursor-pointer disabled:opacity-50"
                >

                    <ArrowLeft size={20} />

                    Back to Schedule

                </button>

                {successfulMeal ? (

                    /* Successful attendance */

                    <div className="bg-white border border-gray-200 rounded-3xl p-8 text-center">

                        <div className="w-24 h-24 rounded-full bg-green-50 flex items-center justify-center mx-auto">

                            <CheckCircle2
                                size={58}
                                className="text-primary"
                            />

                        </div>

                        <h1 className="text-2xl font-bold mt-5">

                            Check-In Successful!

                        </h1>

                        <p className="text-gray-500 mt-3">

                            Your attendance for {successfulMeal.toLowerCase()} has been recorded successfully.

                        </p>

                        <div className="bg-green-50 rounded-xl p-4 mt-6 text-green-700 text-sm">

                            Thank you for confirming your
                            meal attendance.

                        </div>

                        <button
                            onClick={() => navigate('/student')}
                            className="w-full bg-primary text-white rounded-xl py-3 mt-6 font-semibold cursor-pointer"
                        >

                            View Schedule

                        </button>

                        <button
                            onClick={() => {

                                setSuccessfulMeal(null)
                                setError('')

                            }}
                            className="w-full border border-gray-200 rounded-xl py-3 mt-3 cursor-pointer"
                        >

                            Check Another Meal

                        </button>

                    </div>

                ) : (

                    /* Attendance interface */

                    <div className="bg-dark text-white rounded-3xl p-7">

                        <div className="flex items-center gap-2">

                            <ShieldCheck
                                className="text-primary"
                            />

                            <h1 className="text-xl font-bold">

                                Mess Hall Check-In

                            </h1>

                        </div>

                        <p className="text-gray-400 text-sm mt-3">

                            Record attendance for your
                            confirmed meal.

                        </p>

                        {/* Student identity */}

                        <div className="bg-white/10 border border-white/10 rounded-2xl p-5 mt-6">

                            <div className="flex items-center gap-3">

                                <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center">

                                    <Utensils size={23} />

                                </div>

                                <div className="min-w-0">

                                    <p className="font-semibold break-words">

                                        {studentName}

                                    </p>

                                    <p className="text-xs text-gray-400 mt-1 break-all">

                                        {studentRegistration}

                                    </p>

                                </div>

                            </div>

                            <div className="border-t border-white/10 mt-4 pt-4 grid grid-cols-2 gap-3">

                                <div>

                                    <p className="text-xs text-gray-400">

                                        Block

                                    </p>

                                    <p className="font-medium mt-1">

                                        {profile?.block || '—'}

                                    </p>

                                </div>

                                <div>

                                    <p className="text-xs text-gray-400">

                                        Room

                                    </p>

                                    <p className="font-medium mt-1">

                                        {profile?.room || '—'}

                                    </p>

                                </div>

                            </div>

                        </div>

                        {!ready ? (

                            <div className="text-center py-8">

                                <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />

                                <p className="text-sm text-gray-400 mt-3">

                                    Checking meal availability...

                                </p>

                            </div>

                        ) : (

                            <>

                                <div className="mt-7">

                                    <label
                                        htmlFor="meal-selection"
                                        className="text-sm text-gray-300"
                                    >

                                        Select your meal

                                    </label>

                                    <select
                                        id="meal-selection"
                                        disabled={
                                            submitting ||
                                            eligibleMeals.length === 0
                                        }
                                        value={
                                            selectedMeal
                                                ? selectedSessionId
                                                : ''
                                        }
                                        onChange={event => {

                                            setSelectedSessionId(
                                                event.target.value
                                            )

                                            setError('')

                                        }}
                                        className="w-full bg-white text-dark rounded-xl p-3 mt-2 disabled:opacity-50"
                                    >

                                        <option value="">

                                            Choose an eligible meal

                                        </option>

                                        {eligibleMeals.map(meal => (

                                            <option
                                                key={meal.sessionId}
                                                value={meal.sessionId}
                                            >

                                                {meal.type}

                                            </option>

                                        ))}

                                    </select>

                                </div>

                                {selectedMeal && (

                                    <div className="bg-white/10 rounded-xl p-4 mt-4 flex items-center gap-3">

                                        <Clock
                                            size={20}
                                            className="text-primary shrink-0"
                                        />

                                        <div>

                                            <p className="text-sm font-semibold">

                                                Attendance is open

                                            </p>

                                            <p className="text-xs text-gray-400 mt-1">

                                                Check in before {
                                                formatTime(
                                                    selectedMeal.serviceEnd
                                                )
                                            }

                                            </p>

                                        </div>

                                    </div>

                                )}

                                {eligibleMeals.length === 0 && (

                                    <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 flex gap-3 mt-5">

                                        <AlertCircle
                                            size={20}
                                            className="text-amber-300 shrink-0"
                                        />

                                        <div>

                                            <p className="text-sm font-semibold text-amber-300">

                                                No eligible meals

                                            </p>

                                            <p className="text-xs text-gray-400 mt-2 leading-relaxed">

                                                You must confirm a meal
                                                in advance and check in
                                                during its service hours.
                                                Already recorded attendance
                                                cannot be submitted again.

                                            </p>

                                        </div>

                                    </div>

                                )}

                                {error && (

                                    <div
                                        role="alert"
                                        className="bg-red-500/10 text-red-300 rounded-xl p-3 text-sm mt-4"
                                    >

                                        {error}

                                    </div>

                                )}

                                <button
                                    disabled={
                                        !selectedMeal ||
                                        submitting
                                    }
                                    onClick={handleCheckIn}
                                    className="w-full bg-primary text-white rounded-xl py-3 mt-5 font-semibold cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                                >

                                    {submitting && (

                                        <Loader2
                                            size={18}
                                            className="animate-spin"
                                        />

                                    )}

                                    {submitting
                                        ? 'Recording attendance...'
                                        : 'Confirm Check-In'}

                                </button>

                            </>

                        )}

                        <p className="text-xs text-gray-400 text-center mt-5 leading-relaxed">

                            Self-service attendance.
                            Physical presence verification
                            is not enabled yet.

                        </p>

                    </div>

                )}

            </div>

        </div>
    )
}