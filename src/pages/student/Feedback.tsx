import { useEffect, useRef, useState } from 'react'
import {
    ArrowLeft,
    Star,
    CheckCircle2,
    ShieldCheck,
    AlertCircle,
    Loader2,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'

interface EligibleMeal {
    session_id: string
    meal_id: string
    meal_date: string
    hostel_name: string
}

const feedbackTags = [
    'Excellent Taste',
    'Hygiene OK',
    'Good Quantity',
    'Long Queue',
    'Less Portions',
    'Needs Improvement',
]

export default function Feedback() {

    const navigate = useNavigate()
    const { user } = useAuth()

    const userId = user?.id

    const [eligibleMeals, setEligibleMeals] =
        useState<EligibleMeal[]>([])

    const [selectedMeal, setSelectedMeal] = useState('')
    const [rating, setRating] = useState(0)
    const [tags, setTags] = useState<string[]>([])
    const [comment, setComment] = useState('')

    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [submitted, setSubmitted] = useState(false)

    const [error, setError] = useState('')
    const [loadError, setLoadError] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)

    const submittingRef = useRef(false)

    useEffect(() => {

        let active = true

        setEligibleMeals([])
        setSelectedMeal('')
        setLoading(true)
        setLoadError('')

        if (!userId) {
            setLoading(false)
            return
        }

        async function loadEligibleMeals() {

            try {

                // Load recent authenticated meal history.

                const { data, error: historyError } =
                    await supabase.rpc(
                        'get_student_meal_history',
                        { p_days: 2 }
                    )

                if (historyError) throw historyError

                const candidates = (data ?? []).filter(
                    (row: {
                        checked_in: boolean
                        status: string
                        feedback_submitted: boolean
                    }) =>
                        row.checked_in === true &&
                        row.status === 'eating' &&
                        row.feedback_submitted === false
                ) as EligibleMeal[]

                if (candidates.length === 0) {

                    if (active) setEligibleMeals([])

                    return
                }

                // Verify the actual feedback time window.

                const { data: sessions, error: sessionError } =
                    await supabase
                        .from('hostel_meal_sessions')
                        .select('id, service_start, service_end')
                        .in(
                            'id',
                            candidates.map(row => row.session_id)
                        )

                if (sessionError) throw sessionError

                const now = Date.now()

                const allowedIds = new Set(
                    (sessions ?? [])
                        .filter(session => {

                            const start = new Date(
                                session.service_start
                            ).getTime()

                            const end = new Date(
                                session.service_end
                            ).getTime()

                            return (
                                now >= start &&
                                now < end + 86400000
                            )
                        })
                        .map(session => session.id)
                )

                if (!active) return

                setEligibleMeals(
                    candidates.filter(
                        row => allowedIds.has(row.session_id)
                    )
                )

            } catch (error) {

                console.error('Feedback loading error:', error)

                if (active) {

                    setLoadError(
                        'Unable to load eligible meals. Please try again.'
                    )

                }

            } finally {

                if (active) setLoading(false)

            }
        }

        void loadEligibleMeals()

        return () => {
            active = false
        }

    }, [userId, refreshKey])

    function toggleTag(tag: string) {

        setTags(previous =>
            previous.includes(tag)
                ? previous.filter(item => item !== tag)
                : [...previous, tag]
        )
    }

    function resetForm() {

        setSelectedMeal('')
        setRating(0)
        setTags([])
        setComment('')
        setError('')
        setSubmitted(false)
        setRefreshKey(previous => previous + 1)

    }

    async function submitFeedback() {

        if (
            submittingRef.current ||
            loading ||
            !userId ||
            rating < 1 ||
            rating > 5 ||
            !eligibleMeals.some(
                meal => meal.session_id === selectedMeal
            )
        ) return

        submittingRef.current = true

        setSubmitting(true)
        setError('')

        try {

            // The database independently verifies attendance,
            // rating validity, time window and duplicate reviews.

            const { error: submitError } =
                await supabase.rpc(
                    'submit_hostel_meal_feedback',
                    {
                        p_session_id: selectedMeal,
                        p_rating: rating,
                        p_tags: tags,
                        p_comment: comment.trim(),
                    }
                )

            if (submitError) throw submitError

            setEligibleMeals(previous =>
                previous.filter(
                    meal => meal.session_id !== selectedMeal
                )
            )

            setSubmitted(true)

        } catch (error) {

            console.error('Feedback submission error:', error)

            setError(
                'Unable to submit feedback. The review window may have expired, or feedback may already exist for this meal.'
            )

        } finally {

            submittingRef.current = false
            setSubmitting(false)

        }
    }

    return (

        <div className="min-h-screen bg-background p-5">

            <div className="max-w-lg mx-auto">

                <button
                    type="button"
                    disabled={submitting}
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2 text-gray-500 mb-6 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <div className="bg-white border border-gray-200 rounded-3xl p-6">

                    {submitted ? (

                        <div className="text-center py-8">

                            <CheckCircle2
                                size={70}
                                className="text-primary mx-auto"
                            />

                            <h1 className="text-2xl font-bold mt-5">
                                Feedback Submitted!
                            </h1>

                            <p className="text-gray-500 mt-3">
                                Thank you for helping improve
                                your hostel dining experience.
                            </p>

                            <button
                                onClick={() => navigate('/student')}
                                className="w-full bg-primary text-white rounded-xl py-3 mt-6 font-semibold"
                            >
                                Return to Dashboard
                            </button>

                            <button
                                onClick={resetForm}
                                className="w-full border border-gray-200 rounded-xl py-3 mt-3"
                            >
                                Rate Another Meal
                            </button>

                        </div>

                    ) : (

                        <>

                            <h1 className="text-2xl font-bold">
                                Rate Your Meal
                            </h1>

                            <p className="text-sm text-gray-500 mt-2">
                                Your feedback makes every meal better.
                            </p>

                            <div className="bg-green-50 border border-green-200 rounded-xl p-4 mt-5 flex gap-3">

                                <ShieldCheck className="text-primary shrink-0" />

                                <p className="text-sm text-green-700">
                                    Feedback is available for
                                    attended meals until 24 hours
                                    after service ends.
                                </p>

                            </div>

                            {loading ? (

                                <div className="text-center py-10">

                                    <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto" />

                                    <p className="text-sm text-gray-500 mt-3">
                                        Loading eligible meals...
                                    </p>

                                </div>

                            ) : loadError ? (

                                <div className="bg-red-50 rounded-xl p-4 mt-5">

                                    <p className="text-sm text-red-600">
                                        {loadError}
                                    </p>

                                    <button
                                        onClick={() =>
                                            setRefreshKey(previous => previous + 1)
                                        }
                                        className="text-sm font-semibold text-red-700 mt-3"
                                    >
                                        Try Again
                                    </button>

                                </div>

                            ) : eligibleMeals.length === 0 ? (

                                <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 mt-6">

                                    <div className="flex gap-3">

                                        <AlertCircle className="text-amber-600 shrink-0" />

                                        <div>

                                            <h3 className="font-semibold text-amber-800">
                                                No meals available to rate
                                            </h3>

                                            <p className="text-sm text-amber-700 mt-2">
                                                Attend a meal and record
                                                your check-in before
                                                submitting feedback.
                                                Each meal can be rated once.
                                            </p>

                                        </div>

                                    </div>

                                    <button
                                        onClick={() => navigate('/student/check-in')}
                                        className="w-full bg-white border border-amber-200 rounded-xl py-3 mt-4 text-sm font-semibold text-amber-800"
                                    >
                                        Go to Check-In
                                    </button>

                                </div>

                            ) : (

                                <>

                                    <label
                                        htmlFor="feedback-meal"
                                        className="block text-sm font-medium mt-6"
                                    >
                                        Select your meal
                                    </label>

                                    <select
                                        id="feedback-meal"
                                        value={selectedMeal}
                                        disabled={submitting}
                                        onChange={event => {

                                            setSelectedMeal(event.target.value)
                                            setRating(0)
                                            setTags([])
                                            setComment('')
                                            setError('')

                                        }}
                                        className="w-full border border-gray-200 rounded-xl p-3 mt-2"
                                    >

                                        <option value="">
                                            Select an attended meal
                                        </option>

                                        {eligibleMeals.map(meal => (

                                            <option
                                                key={meal.session_id}
                                                value={meal.session_id}
                                            >
                                                {meal.meal_id.charAt(0).toUpperCase() +
                                                    meal.meal_id.slice(1)}
                                                {' — '}
                                                {meal.meal_date}
                                            </option>

                                        ))}

                                    </select>

                                    <h2 className="text-center font-semibold mt-7">
                                        How was your meal?
                                    </h2>

                                    <div className="flex justify-center gap-3 mt-4">

                                        {[1, 2, 3, 4, 5].map(value => (

                                            <button
                                                key={value}
                                                type="button"
                                                disabled={submitting}
                                                aria-label={`Rate ${value} stars`}
                                                aria-pressed={value === rating}
                                                onClick={() => setRating(value)}
                                                className="cursor-pointer"
                                            >

                                                <Star
                                                    size={34}
                                                    className={
                                                        value <= rating
                                                            ? 'fill-yellow-400 text-yellow-400'
                                                            : 'text-gray-300'
                                                    }
                                                />

                                            </button>

                                        ))}

                                    </div>

                                    <p className="text-center text-sm text-gray-500 mt-2">

                                        {[
                                            'Select a rating',
                                            'Very poor',
                                            'Poor',
                                            'Average',
                                            'Good',
                                            'Excellent',
                                        ][rating]}

                                    </p>

                                    <h3 className="font-semibold text-sm mt-7">
                                        What went well or needs improvement?
                                    </h3>

                                    <div className="flex flex-wrap gap-2 mt-3">

                                        {feedbackTags.map(tag => (

                                            <button
                                                key={tag}
                                                type="button"
                                                disabled={submitting}
                                                aria-pressed={tags.includes(tag)}
                                                onClick={() => toggleTag(tag)}
                                                className={`px-3 py-2 rounded-full text-xs border cursor-pointer ${
                                                    tags.includes(tag)
                                                        ? 'bg-green-50 border-primary text-green-700'
                                                        : 'bg-gray-50 border-gray-200 text-gray-600'
                                                }`}
                                            >
                                                {tag}
                                            </button>

                                        ))}

                                    </div>

                                    <textarea
                                        value={comment}
                                        disabled={submitting}
                                        maxLength={1000}
                                        onChange={event =>
                                            setComment(event.target.value)
                                        }
                                        placeholder="Additional comments..."
                                        rows={4}
                                        className="w-full border border-gray-200 rounded-xl p-3 mt-5 resize-none outline-none focus:border-primary"
                                    />

                                    <p className="text-right text-xs text-gray-400 mt-1">
                                        {comment.length}/1000
                                    </p>

                                    {error && (

                                        <div
                                            role="alert"
                                            className="bg-red-50 text-red-600 rounded-xl p-3 text-sm mt-4"
                                        >
                                            {error}
                                        </div>

                                    )}

                                    <button
                                        type="button"
                                        onClick={submitFeedback}
                                        disabled={
                                            !selectedMeal ||
                                            rating === 0 ||
                                            submitting
                                        }
                                        className="w-full bg-primary text-white font-semibold rounded-xl py-3 mt-5 cursor-pointer disabled:opacity-40 flex items-center justify-center gap-2"
                                    >

                                        {submitting && (
                                            <Loader2 size={18} className="animate-spin" />
                                        )}

                                        {submitting
                                            ? 'Submitting feedback...'
                                            : 'Submit Honest Feedback'}

                                    </button>

                                </>

                            )}

                        </>

                    )}

                </div>

            </div>

        </div>

    )
}