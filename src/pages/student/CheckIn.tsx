
import { useState, useRef } from 'react'

import {
    ArrowLeft,
    QrCode,
    CheckCircle2,
    ShieldCheck,
    AlertCircle,
    Loader2,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { meals, student } from '../../data/meals'
import { useMeals } from '../../context/MealContext'

export default function CheckIn() {
    const navigate = useNavigate()

    const {
        responses,
        checkIn,
        isAttendanceOpen,
    } = useMeals()

    const [selectedMeal, setSelectedMeal] = useState('')
    const [success, setSuccess] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')

    const submittingRef = useRef(false)

    const eligibleMeals = meals.filter(meal =>
        isAttendanceOpen(meal.id) &&
        responses.some(response =>
            response.mealId === meal.id &&
            response.status === 'eating' &&
            !response.checkedIn
        )
    )

    const isEligible = eligibleMeals.some(
        meal => meal.id === selectedMeal
    )

    async function handleCheckIn() {
        if (!isEligible || submittingRef.current) return

        submittingRef.current = true
        setSubmitting(true)
        setError('')

        try {
            const completed = await checkIn(selectedMeal)

            if (completed) {
                setSuccess(true)
            } else {
                setError(
                    'Check-in could not be completed. Please verify meal availability and try again.'
                )
            }

        } catch (error) {
            console.error('Check-in failed:', error)

            setError(
                'Unable to complete check-in. Please try again.'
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
                    className="flex items-center gap-2
                    text-gray-500 mb-6 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                {success ? (
                    <div className="bg-white border border-gray-200
                    rounded-3xl p-8 text-center">

                        <CheckCircle2
                            size={80}
                            className="text-primary mx-auto"
                        />

                        <h1 className="text-2xl font-bold mt-5">
                            Check-In Successful!
                        </h1>

                        <p className="text-gray-500 mt-3">
                            Your demo attendance has been recorded.
                        </p>

                        <div className="bg-green-50 rounded-xl
                        p-4 mt-6 text-green-700 text-sm">
                            You are now eligible to rate this meal.
                        </div>

                        <button
                            onClick={() =>
                                navigate('/student/feedback')
                            }
                            className="w-full bg-primary text-white
                            rounded-xl py-3 mt-6 font-semibold
                            cursor-pointer"
                        >
                            Rate Your Meal
                        </button>

                        <button
                            onClick={() => navigate('/student')}
                            className="w-full border border-gray-200
                            rounded-xl py-3 mt-3 cursor-pointer"
                        >
                            View Schedule
                        </button>

                    </div>
                ) : (
                    <div className="bg-dark text-white
                    rounded-3xl p-7">

                        <div className="flex items-center gap-2">

                            <ShieldCheck className="text-primary" />

                            <h1 className="text-xl font-bold">
                                Mess Hall Entry
                            </h1>

                        </div>

                        <p className="text-gray-400 text-sm mt-3">
                            {student.name} · {student.block}
                        </p>

                        <div className="bg-white text-dark
                        rounded-2xl p-6 w-fit mx-auto my-8
                        border-2 border-primary">

                            <QrCode size={150} />

                        </div>

                        <p className="text-center text-xs text-gray-400">
                            Demo Student Identifier
                        </p>

                        <p className="text-center font-mono mt-2">
                            {student.id}
                        </p>

                        <div className="mt-7">

                            <label
                                htmlFor="meal-selection"
                                className="text-sm text-gray-300"
                            >
                                Select your meal
                            </label>

                            <select
                                id="meal-selection"
                                value={isEligible ? selectedMeal : ''}
                                disabled={submitting}
                                onChange={e => {
                                    setSelectedMeal(e.target.value)
                                    setError('')
                                }}
                                className="w-full bg-white text-dark
                                rounded-xl p-3 mt-2"
                            >
                                <option value="">
                                    Choose an eligible meal
                                </option>

                                {eligibleMeals.map(meal => (
                                    <option
                                        key={meal.id}
                                        value={meal.id}
                                    >
                                        {meal.type} — {meal.name}
                                    </option>
                                ))}

                            </select>

                        </div>

                        {eligibleMeals.length === 0 && !submitting && (
                            <div className="flex gap-2 text-sm
                            text-amber-300 mt-4">

                                <AlertCircle
                                    size={20}
                                    className="shrink-0"
                                />

                                <p>
                                    No eligible meals available.
                                    Check-in is only available during
                                    scheduled service hours for
                                    confirmed meals.
                                </p>

                            </div>
                        )}

                        {error && (
                            <div
                                role="alert"
                                className="bg-red-500/10
                                text-red-300 rounded-xl p-3
                                text-sm mt-4"
                            >
                                {error}
                            </div>
                        )}

                        <button
                            disabled={!isEligible || submitting}
                            onClick={handleCheckIn}
                            className="w-full bg-primary text-white
                            rounded-xl py-3 mt-5 font-semibold
                            cursor-pointer disabled:opacity-40
                            disabled:cursor-not-allowed
                            flex items-center justify-center gap-2"
                        >
                            {submitting ? (
                                <>
                                    <Loader2
                                        size={18}
                                        className="animate-spin"
                                    />
                                    Recording Attendance...
                                </>
                            ) : (
                                'Simulate Check-In'
                            )}
                        </button>

                        <p className="text-xs text-gray-400
                        text-center mt-4">
                            Prototype mode — QR scanning is simulated.
                        </p>

                    </div>
                )}

            </div>
        </div>
    )
}
