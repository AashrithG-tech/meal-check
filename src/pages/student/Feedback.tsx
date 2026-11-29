import { useState } from 'react'
import {
    ArrowLeft,
    Star,
    CheckCircle2,
    ShieldCheck,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { meals } from '../../data/meals'
import { useMeals } from '../../context/MealContext'

interface Review {
    mealId: string
    rating: number
    tags: string[]
    comment: string
    date: string
}

const STORAGE_KEY = 'mealcheck-feedback'

function loadReviews(): Review[] {
    try {
        return JSON.parse(
            localStorage.getItem(STORAGE_KEY) || '[]'
        )
    } catch {
        return []
    }
}

export default function Feedback() {
    const navigate = useNavigate()
    const { responses } = useMeals()

    const [reviews, setReviews] = useState<Review[]>(loadReviews)
    const [selectedMeal, setSelectedMeal] = useState('')
    const [rating, setRating] = useState(0)
    const [tags, setTags] = useState<string[]>([])
    const [comment, setComment] = useState('')
    const [submitted, setSubmitted] = useState(false)

    const eligibleMeals = meals.filter(meal =>
        responses.some(response =>
            response.mealId === meal.id &&
            response.checkedIn
        ) &&
        !reviews.some(review => review.mealId === meal.id)
    )

    const feedbackTags = [
        'Excellent Taste',
        'Hygiene OK',
        'Good Quantity',
        'Long Queue',
        'Less Portions',
        'Needs Improvement',
    ]

    function toggleTag(tag: string) {
        setTags(previous =>
            previous.includes(tag)
                ? previous.filter(item => item !== tag)
                : [...previous, tag]
        )
    }

    function submitFeedback() {
        if (
            !rating ||
            !eligibleMeals.some(meal => meal.id === selectedMeal)
        ) return

        const updated = [
            ...reviews,
            {
                mealId: selectedMeal,
                rating,
                tags,
                comment,
                date: new Date().toISOString(),
            },
        ]

        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(updated)
        )

        setReviews(updated)
        setSubmitted(true)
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

                            <select
                                value={selectedMeal}
                                onChange={e =>
                                    setSelectedMeal(e.target.value)
                                }
                                className="w-full border border-gray-200
                                rounded-xl p-3 mt-5"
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

                            {eligibleMeals.length === 0 && (
                                <p className="text-sm text-amber-600 mt-3">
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

                            <h3 className="font-semibold text-sm mt-7">
                                What went well or needs improvement?
                            </h3>

                            <div className="flex flex-wrap gap-2 mt-3">

                                {feedbackTags.map(tag => (
                                    <button
                                        key={tag}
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
                                onChange={e =>
                                    setComment(e.target.value)
                                }
                                placeholder="Additional comments..."
                                rows={4}
                                className="w-full border border-gray-200
                                rounded-xl p-3 mt-5 resize-none
                                outline-none focus:border-primary"
                            />

                            <button
                                onClick={submitFeedback}
                                disabled={!selectedMeal || rating === 0}
                                className="w-full bg-primary text-white
                                font-semibold rounded-xl py-3 mt-5
                                cursor-pointer disabled:opacity-40"
                            >
                                Submit Honest Feedback
                            </button>

                        </>
                    )}

                </div>
            </div>
        </div>
    )
}