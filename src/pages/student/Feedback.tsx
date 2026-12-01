
import { useState, useEffect, useRef } from 'react'
import {
    ArrowLeft,
    Star,
    CheckCircle2,
    ShieldCheck,
    Loader2,
    AlertCircle,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { meals } from '../../data/meals'
import { useMeals } from '../../context/MealContext'
import { useAuth } from '../../context/AuthContext'
import {
    fetchFeedback,
    submitMealFeedback,
} from '../../lib/feedback'
import type { MealFeedback } from '../../types'

export default function Feedback() {
    const navigate = useNavigate()
    const { responses } = useMeals()
    const { user } = useAuth()

    const studentId = user?.id

    const [reviews, setReviews] = useState<MealFeedback[]>([])
    const [selectedMeal, setSelectedMeal] = useState('')
    const [rating, setRating] = useState(0)
    const [tags, setTags] = useState<string[]>([])
    const [comment, setComment] = useState('')
    const [submitted, setSubmitted] = useState(false)

    const [loadingReviews, setLoadingReviews] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [feedbackError, setFeedbackError] = useState('')
    const [loadFailed, setLoadFailed] = useState(false)

    const submittingRef = useRef(false)

    useEffect(() => {
        let active = true

        async function loadFeedback() {
            setReviews([])
            setLoadingReviews(true)
            setFeedbackError('')
            setLoadFailed(false)

            if (!studentId) {
                setLoadingReviews(false)
                return
            }

            try {
                const data = await fetchFeedback(studentId)

                if (active) {
                    setReviews(data)
                }
            } catch (error) {
                console.error('Feedback loading failed:', error)

                if (active) {
                    setLoadFailed(true)
                    setFeedbackError(
                        'Unable to load feedback. Please refresh the page.'
                    )
                }
            } finally {
                if (active) {
                    setLoadingReviews(false)
                }
            }
        }

        void loadFeedback()

        return () => {
            active = false
        }
    }, [studentId])

    const eligibleMeals = meals.filter(meal =>
        responses.some(response =>
            response.mealId === meal.id &&
            response.checkedIn
        ) &&
        !reviews.some(review =>
            review.mealId === meal.id
        )
    )

    const feedbackTags = [
        'Excellent Taste',
        'Hygiene OK',
        'Good Quantity',
        'Long Queue',
        'Less Portions',
        'Needs Improvement',
    ]

    const canSubmit =
        Boolean(studentId) &&
        Boolean(selectedMeal) &&
        rating > 0 &&
        !loadingReviews &&
        !loadFailed &&
        !submitting &&
        eligibleMeals.some(meal =>
            meal.id === selectedMeal
        )

    function toggleTag(tag: string) {
        setTags(previous =>
            previous.includes(tag)
                ? previous.filter(item => item !== tag)
                : [...previous, tag]
        )
    }

    async function submitFeedback() {
        if (
            !studentId ||
            !canSubmit ||
            submittingRef.current
        ) return

        submittingRef.current = true
        setSubmitting(true)
        setFeedbackError('')

        try {
            await submitMealFeedback({
                studentId,
                mealId: selectedMeal,
                rating,
                tags,
                comment,
            })

            setSubmitted(true)

        } catch (error) {
            console.error('Feedback submission failed:', error)

            setFeedbackError(
                error instanceof Error
                    ? error.message
                    : 'Unable to submit feedback. Please try again.'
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
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2
                    text-gray-500 mb-6 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <div className="bg-white border border-gray-200
                rounded-3xl p-6">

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

                            <p className="text-sm text-green-600 mt-2">
                                Your feedback has been securely saved.
                            </p>

                            <button
                                onClick={() => navigate('/student')}
                                className="w-full bg-primary text-white
                                rounded-xl py-3 mt-6 cursor-pointer"
                            >
                                Return to Dashboard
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

                            <div className="bg-green-50
                            border border-green-200 rounded-xl
                            p-4 mt-5 flex gap-3">

                                <ShieldCheck
                                    className="text-primary shrink-0"
                                />

                                <p className="text-sm text-green-700">
                                    Feedback is available only for
                                    checked-in meals.
                                </p>

                            </div>

                            {loadingReviews && (
                                <div className="flex items-center gap-2
                                text-sm text-gray-500 mt-4">

                                    <Loader2
                                        size={16}
                                        className="animate-spin"
                                    />

                                    Loading verified meals...

                                </div>
                            )}

                            <select
                                value={selectedMeal}
                                disabled={
                                    loadingReviews ||
                                    submitting ||
                                    loadFailed
                                }
                                onChange={e =>
                                    setSelectedMeal(e.target.value)
                                }
                                className="w-full border border-gray-200
                                rounded-xl p-3 mt-5 disabled:opacity-50"
                            >
                                <option value="">
                                    Select a verified meal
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

                            {!loadingReviews &&
                                !loadFailed &&
                                eligibleMeals.length === 0 && (
                                    <p className="text-sm
                                    text-amber-600 mt-3">
                                        No verified, unrated meals available.
                                    </p>
                                )}

                            <h2 className="text-center font-semibold
                            mt-7">
                                How was your meal?
                            </h2>

                            <div className="flex justify-center
                            gap-3 mt-4">

                                {[1, 2, 3, 4, 5].map(value => (
                                    <button
                                        key={value}
                                        aria-label={`Rate ${value} stars`}
                                        aria-pressed={rating === value}
                                        disabled={submitting}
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

                            {rating > 0 && (
                                <p className="text-center text-sm
                                text-gray-500 mt-2">
                                    {rating} out of 5 stars
                                </p>
                            )}

                            <h3 className="font-semibold text-sm mt-7">
                                What went well or needs improvement?
                            </h3>

                            <div className="flex flex-wrap gap-2 mt-3">

                                {feedbackTags.map(tag => (
                                    <button
                                        key={tag}
                                        disabled={submitting}
                                        aria-pressed={tags.includes(tag)}
                                        onClick={() => toggleTag(tag)}
                                        className={`px-3 py-2 rounded-full
                                        text-xs border cursor-pointer ${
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
                                onChange={e =>
                                    setComment(e.target.value)
                                }
                                placeholder="Additional comments..."
                                rows={4}
                                className="w-full border border-gray-200
                                rounded-xl p-3 mt-5 resize-none
                                outline-none focus:border-primary"
                            />

                            <p className="text-xs text-gray-400
                            text-right mt-1">
                                {comment.length}/1000
                            </p>

                            {feedbackError && (
                                <div
                                    role="alert"
                                    className="flex items-start gap-2
                                    bg-red-50 border border-red-200
                                    rounded-xl p-3 mt-4"
                                >
                                    <AlertCircle
                                        size={18}
                                        className="text-red-600 shrink-0"
                                    />

                                    <p className="text-sm text-red-600">
                                        {feedbackError}
                                    </p>
                                </div>
                            )}

                            <button
                                onClick={submitFeedback}
                                disabled={!canSubmit}
                                className="w-full bg-primary text-white
                                font-semibold rounded-xl py-3 mt-5
                                cursor-pointer disabled:opacity-40
                                disabled:cursor-not-allowed
                                flex items-center justify-center gap-2"
                            >
                                {submitting && (
                                    <Loader2
                                        size={18}
                                        className="animate-spin"
                                    />
                                )}

                                {loadingReviews
                                    ? 'Loading Feedback...'
                                    : submitting
                                        ? 'Submitting Feedback...'
                                        : 'Submit Honest Feedback'}
                            </button>

                        </>
                    )}

                </div>
            </div>
        </div>
    )
}
