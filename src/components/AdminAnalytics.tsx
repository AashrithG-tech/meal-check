
import { useEffect, useState } from 'react'
import {
    UserCheck,
    UserRound,
    UserX,
    Star,
    MessageSquare,
    ClipboardCheck,
    Loader2,
    AlertCircle,
} from 'lucide-react'

import { useMeals } from '../context/MealContext'
import { meals, student } from '../data/meals'
import { fetchFeedback } from '../lib/feedback'
import type { MealFeedback } from '../types'

export default function AdminAnalytics() {

    const { responses, getMealPhase } = useMeals()

    const [reviews, setReviews] = useState<MealFeedback[]>([])
    const [feedbackLoading, setFeedbackLoading] = useState(true)
    const [feedbackError, setFeedbackError] = useState('')
    const [lastSynced, setLastSynced] = useState<Date | null>(null)

    useEffect(() => {
        let active = true
        let fetching = false

        async function refreshFeedback() {
            if (fetching || !active) return

            fetching = true

            try {
                const data = await fetchFeedback()

                if (active) {
                    setReviews(data)
                    setFeedbackError('')
                    setLastSynced(new Date())
                }
            } catch (error) {
                console.error('Feedback synchronization failed:', error)

                if (active) {
                    setFeedbackError(
                        'Unable to synchronize feedback. Retrying...'
                    )
                }
            } finally {
                fetching = false

                if (active) {
                    setFeedbackLoading(false)
                }
            }
        }

        void refreshFeedback()

        const interval = window.setInterval(
            refreshFeedback,
            3000
        )

        return () => {
            active = false
            window.clearInterval(interval)
        }
    }, [])

    const confirmed = responses.filter(
        r => r.status === 'eating'
    ).length

    const attended = responses.filter(
        r => r.checkedIn
    ).length

    const awaiting = responses.filter(
        r =>
            r.status === 'eating' &&
            !r.checkedIn &&
            getMealPhase(r.mealId) !== 'closed'
    ).length

    const noShows = responses.filter(
        r =>
            r.status === 'eating' &&
            !r.checkedIn &&
            getMealPhase(r.mealId) === 'closed'
    ).length

    const averageRating = reviews.length
        ? (
            reviews.reduce(
                (sum, review) => sum + review.rating,
                0
            ) / reviews.length
        ).toFixed(1)
        : '—'

    const stats = [
        {
            label: 'Confirmed Meals',
            value: confirmed,
            Icon: UserRound,
            color: 'text-blue-600',
            bg: 'bg-blue-50',
        },
        {
            label: 'Checked In',
            value: attended,
            Icon: UserCheck,
            color: 'text-green-600',
            bg: 'bg-green-50',
        },
        {
            label: 'Awaiting Check-In',
            value: awaiting,
            Icon: ClipboardCheck,
            color: 'text-amber-600',
            bg: 'bg-amber-50',
        },
        {
            label: 'No-Shows',
            value: noShows,
            Icon: UserX,
            color: 'text-red-600',
            bg: 'bg-red-50',
        },
        {
            label: 'Average Meal Rating',
            value: averageRating,
            Icon: Star,
            color: 'text-purple-600',
            bg: 'bg-purple-50',
        },
    ]

    return (
        <section className="space-y-6">

            <div>

                <h2 className="text-2xl font-bold">
                    Attendance & Feedback
                </h2>

                <p className="text-sm text-gray-500 mt-1">
                    Attendance analytics for the interactive demo student
                    and today's submitted meal feedback.
                </p>

            </div>

            {/* Analytics Cards */}

            <div className="grid grid-cols-2
            md:grid-cols-3 xl:grid-cols-5 gap-4">

                {stats.map(({ label, value, Icon, color, bg }) => (
                    <div
                        key={label}
                        className="bg-white border border-gray-200
                        rounded-2xl p-5"
                    >

                        <div className={`${bg} ${color}
                        w-11 h-11 rounded-xl flex
                        items-center justify-center`}>

                            <Icon size={22} />

                        </div>

                        <p className="text-3xl font-bold mt-4">
                            {value}
                        </p>

                        <p className="text-sm text-gray-500 mt-1">
                            {label}
                        </p>

                    </div>
                ))}

            </div>

            {/* No-Show Warning */}

            {noShows > 0 && (
                <div className="flex items-start gap-3
                bg-red-50 border border-red-200
                rounded-2xl p-4">

                    <UserX
                        size={22}
                        className="text-red-600 shrink-0"
                    />

                    <div>

                        <h3 className="font-semibold text-red-700">
                            No-Show Attendance Detected
                        </h3>

                        <p className="text-sm text-red-600 mt-1">
                            {noShows} confirmed meal
                            {noShows === 1 ? '' : 's'} missed
                            by the demo student. These records
                            indicate potential unnecessary
                            food preparation.
                        </p>

                    </div>

                </div>
            )}

            {/* Attendance Records */}

            <div className="bg-white border border-gray-200
            rounded-2xl p-6">

                <h3 className="font-bold text-lg mb-5">
                    Student Attendance Records
                </h3>

                <div className="overflow-x-auto">

                    <table className="w-full text-sm text-left">

                        <thead className="bg-gray-50 text-gray-500">

                        <tr>
                            <th className="p-3">Student</th>
                            <th className="p-3">Meal</th>
                            <th className="p-3">Declaration</th>
                            <th className="p-3">Service Status</th>
                            <th className="p-3">Attendance</th>
                        </tr>

                        </thead>

                        <tbody>

                        {meals.map(meal => {

                            const response = responses.find(
                                r => r.mealId === meal.id
                            )

                            const phase = getMealPhase(meal.id)

                            const isNoShow =
                                response?.status === 'eating' &&
                                !response.checkedIn &&
                                phase === 'closed'

                            const attendanceLabel =
                                response?.checkedIn
                                    ? 'Checked In'
                                    : isNoShow
                                        ? 'No-Show'
                                        : response?.status === 'eating'
                                            ? 'Awaiting'
                                            : response?.status === 'skipping'
                                                ? 'Skipped'
                                                : 'No Response'

                            const attendanceColor =
                                response?.checkedIn
                                    ? 'bg-green-50 text-green-700'
                                    : isNoShow
                                        ? 'bg-red-50 text-red-700'
                                        : response?.status === 'eating'
                                            ? 'bg-amber-50 text-amber-700'
                                            : 'bg-gray-100 text-gray-600'

                            const phaseColor =
                                phase === 'open'
                                    ? 'bg-green-50 text-green-700'
                                    : phase === 'locked'
                                        ? 'bg-amber-50 text-amber-700'
                                        : 'bg-gray-100 text-gray-600'

                            return (
                                <tr
                                    key={meal.id}
                                    className="border-b
                                        border-gray-100"
                                >

                                    <td className="p-3">

                                        <p className="font-medium">
                                            {student.name}
                                        </p>

                                        <p className="text-xs
                                            text-gray-400">
                                            {student.id}
                                        </p>

                                    </td>

                                    <td className="p-3">
                                        {meal.type}
                                    </td>

                                    <td className="p-3 capitalize">
                                        {response?.status || 'pending'}
                                    </td>

                                    <td className="p-3">

                                            <span className={`px-3 py-1
                                            rounded-full text-xs
                                            font-medium capitalize
                                            whitespace-nowrap ${phaseColor}`}>

                                                {phase}

                                            </span>

                                    </td>

                                    <td className="p-3">

                                            <span className={`px-3 py-1
                                            rounded-full text-xs
                                            font-medium whitespace-nowrap
                                            ${attendanceColor}`}>

                                                {attendanceLabel}

                                            </span>

                                    </td>

                                </tr>
                            )
                        })}

                        </tbody>

                    </table>

                </div>

            </div>

            {/* Student Feedback */}

            <div className="bg-white border border-gray-200
            rounded-2xl p-6">

                <div className="flex flex-wrap items-center
                justify-between gap-3 mb-5">

                    <div className="flex items-center gap-2">

                        <MessageSquare className="text-primary" />

                        <h3 className="font-bold text-lg">
                            Student Meal Feedback
                        </h3>

                    </div>

                    {!feedbackLoading && !feedbackError && (
                        <div className="flex items-center gap-2
                        bg-green-50 text-green-700 text-xs
                        font-medium px-3 py-1.5 rounded-full">

                            <span className="w-2 h-2
                            rounded-full bg-green-500" />

                            Auto-sync enabled

                        </div>
                    )}

                </div>

                {lastSynced && (
                    <p className="text-xs text-gray-400 mb-4">
                        Last synchronized:{' '}
                        {lastSynced.toLocaleTimeString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                        })}
                        {' '}IST
                    </p>
                )}

                {feedbackError && (
                    <div
                        role="alert"
                        className="flex items-center gap-2
                        bg-red-50 border border-red-200
                        rounded-xl p-3 mb-4"
                    >

                        <AlertCircle
                            size={18}
                            className="text-red-600 shrink-0"
                        />

                        <p className="text-sm text-red-600">
                            {feedbackError}
                            {reviews.length > 0 &&
                                ' Showing last retrieved feedback.'}
                        </p>

                    </div>
                )}

                {feedbackLoading ? (

                    <div className="flex flex-col items-center
                    justify-center py-10 text-gray-400 gap-3">

                        <Loader2
                            size={28}
                            className="animate-spin text-primary"
                        />

                        <p>Loading student feedback...</p>

                    </div>

                ) : reviews.length === 0 ? (

                    <div className="text-center py-10
                    text-gray-400">

                        <MessageSquare
                            size={36}
                            className="mx-auto mb-3"
                        />

                        <p>
                            {feedbackError
                                ? 'Feedback temporarily unavailable.'
                                : 'No feedback submitted today.'}
                        </p>

                        {!feedbackError && (
                            <p className="text-xs mt-2">
                                New feedback will appear here automatically.
                            </p>
                        )}

                    </div>

                ) : (

                    <>

                        <div className="flex flex-wrap items-center
                        gap-3 mb-5">

                            <span className="bg-gray-100
                            text-gray-600 text-sm px-3 py-2
                            rounded-xl">

                                {reviews.length}{' '}
                                {reviews.length === 1
                                    ? 'Review'
                                    : 'Reviews'}

                            </span>

                            <span className="flex items-center gap-2
                            bg-yellow-50 text-yellow-700
                            text-sm px-3 py-2 rounded-xl">

                                <Star
                                    size={16}
                                    className="fill-yellow-400
                                    text-yellow-400"
                                />

                                {averageRating}/5 Average Rating

                            </span>

                        </div>

                        <div className="space-y-4">

                            {reviews.map(review => (

                                <div
                                    key={review.id}
                                    className="border border-gray-200
                                    rounded-xl p-4"
                                >

                                    <div className="flex flex-wrap
                                    items-center justify-between gap-2">

                                        <h4 className="font-semibold">

                                            {meals.find(
                                                m => m.id === review.mealId
                                            )?.name || review.mealId}

                                        </h4>

                                        <div
                                            className="flex gap-1"
                                            aria-label={`${review.rating} out of 5 stars`}
                                        >

                                            {[1, 2, 3, 4, 5].map(value => (

                                                <Star
                                                    key={value}
                                                    size={18}
                                                    className={
                                                        value <= review.rating
                                                            ? 'fill-yellow-400 text-yellow-400'
                                                            : 'text-gray-300'
                                                    }
                                                />

                                            ))}

                                        </div>

                                    </div>

                                    <p className="text-sm text-gray-500 mt-2">
                                        {review.studentName}
                                    </p>

                                    <p className="text-xs text-gray-400
                                    capitalize mt-1">

                                        {review.mealId}

                                    </p>

                                    {review.tags.length > 0 && (

                                        <div className="flex flex-wrap
                                        gap-2 mt-3">

                                            {review.tags.map(tag => (

                                                <span
                                                    key={tag}
                                                    className="bg-green-50
                                                    text-green-700 text-xs
                                                    px-3 py-1 rounded-full"
                                                >

                                                    {tag}

                                                </span>

                                            ))}

                                        </div>

                                    )}

                                    {review.comment && (

                                        <p className="text-sm
                                        text-gray-600 mt-3
                                        whitespace-pre-wrap break-words">

                                            {review.comment}

                                        </p>

                                    )}

                                    <p className="text-xs
                                    text-gray-400 mt-3">

                                        {new Date(
                                            review.date
                                        ).toLocaleString('en-IN', {
                                            timeZone: 'Asia/Kolkata',
                                        })}

                                    </p>

                                </div>

                            ))}

                        </div>

                    </>

                )}

            </div>

        </section>
    )
}
