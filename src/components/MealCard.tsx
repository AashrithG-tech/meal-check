
import {
    Coffee,
    Sun,
    Moon,
    Clock,
    CheckCircle2,
    XCircle,
    AlertCircle,
    Lock,
    Utensils,
    Loader2,
    QrCode,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import type { Meal } from '../types'
import { useMeals } from '../context/MealContext'

// Convert database time into readable AM/PM format

function formatTime(time: string): string {
    const [hours, minutes] =
        time.split(':').map(Number)

    const period = hours >= 12 ? 'PM' : 'AM'

    const formattedHours = hours % 12 || 12

    const formattedMinutes =
        String(minutes).padStart(2, '0')

    return `${formattedHours}:${formattedMinutes} ${period}`
}

export default function MealCard({
                                     meal,
                                 }: {
    meal: Meal
}) {
    const navigate = useNavigate()

    const {
        getMealStatus,
        setMealStatus,
        responses,
        getMealPhase,
        isAttendanceOpen,
        schedules,
        ready,
    } = useMeals()

    // Server-controlled meal schedule

    const schedule = schedules[meal.id]

    const displayTime = ready && schedule
        ? `${formatTime(schedule.service_start)} - ${formatTime(schedule.service_end)}`
        : 'Synchronizing schedule...'

    const displayCutoff = ready && schedule
        ? formatTime(schedule.declaration_cutoff)
        : 'Loading...'

    // Current meal status

    const phase = getMealPhase(meal.id)

    const status = getMealStatus(meal.id)

    const attendanceOpen =
        isAttendanceOpen(meal.id)

    const checkedIn = responses.find(
        response => response.mealId === meal.id
    )?.checkedIn

    const declarationOpen =
        ready &&
        phase === 'open' &&
        !meal.locked &&
        !checkedIn

    const Icon =
        meal.type === 'Breakfast'
            ? Coffee
            : meal.type === 'Lunch'
                ? Sun
                : Moon

    return (
        <div className="bg-white rounded-2xl border
        border-gray-200 p-5 shadow-sm">

            {/* Meal Header */}

            <div className="flex items-center
            justify-between gap-2 mb-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary
                    p-3 rounded-xl">

                        <Icon size={22} />

                    </div>

                    <div>

                        <h3 className="font-bold text-lg">
                            {meal.type}
                        </h3>

                        <p className="text-xs text-gray-500">
                            {displayTime}
                        </p>

                    </div>

                </div>

                {/* Student Declaration Status */}

                {!ready ? (
                    <span className="flex items-center gap-1
                    bg-gray-100 text-gray-500 text-xs
                    px-2 py-1 rounded-full">

                        <Loader2
                            size={13}
                            className="animate-spin"
                        />

                        Syncing

                    </span>

                ) : status === 'eating' ? (
                    <span className="flex items-center gap-1
                    bg-green-50 text-green-700 text-xs
                    px-2 py-1 rounded-full font-semibold">

                        <CheckCircle2 size={13} />
                        Eating

                    </span>

                ) : status === 'skipping' ? (
                    <span className="flex items-center gap-1
                    bg-red-50 text-red-600 text-xs
                    px-2 py-1 rounded-full font-semibold">

                        <XCircle size={13} />
                        Skipping

                    </span>

                ) : (
                    <span className="flex items-center gap-1
                    bg-amber-50 text-amber-700 text-xs
                    px-2 py-1 rounded-full font-semibold">

                        <AlertCircle size={13} />
                        Pending

                    </span>
                )}

            </div>

            {/* Meal Name */}

            <h4 className="font-semibold mb-3">
                {meal.name}
            </h4>

            {/* Menu Items */}

            <div className="flex flex-wrap gap-2 mb-4">

                {meal.items.map(item => (
                    <span
                        key={item}
                        className="text-xs text-gray-600
                        bg-gray-100 px-3 py-1.5 rounded-lg"
                    >
                        {item}
                    </span>
                ))}

            </div>

            {/* Dynamic Declaration Cutoff */}

            <div className="flex items-center gap-2
            text-xs text-gray-500 mb-4">

                <Clock size={14} />

                Selection cutoff: {displayCutoff}

            </div>

            {/* Dynamic Meal Lifecycle */}

            {!ready ? (
                <div className="flex items-center
                justify-center gap-2 bg-gray-100
                text-gray-500 rounded-xl py-3 text-sm">

                    <Loader2
                        size={16}
                        className="animate-spin"
                    />

                    Synchronizing Meal Data

                </div>

            ) : checkedIn ? (
                <div className="flex items-center
                justify-center gap-2 bg-green-50
                text-green-700 rounded-xl py-3
                text-sm font-medium">

                    <CheckCircle2 size={16} />

                    Attendance Recorded

                </div>

            ) : phase === 'closed' ? (
                <div className="flex items-center
                justify-center gap-2 bg-gray-100
                text-gray-500 rounded-xl py-3 text-sm">

                    <Lock size={16} />

                    Meal Service Closed

                </div>

            ) : attendanceOpen ? (

                status === 'eating' ? (
                    <button
                        onClick={() =>
                            navigate('/student/check-in')
                        }
                        className="w-full flex items-center
                        justify-center gap-2 bg-primary
                        text-white rounded-xl py-3
                        text-sm font-semibold
                        cursor-pointer transition
                        hover:opacity-90"
                    >
                        <QrCode size={18} />

                        Check In Now

                    </button>

                ) : (
                    <div className="flex items-center
                    justify-center gap-2 bg-blue-50
                    text-blue-700 rounded-xl py-3
                    text-sm font-medium">

                        <Utensils size={16} />

                        {status === 'skipping'
                            ? 'Meal Service Open — Skipping'
                            : 'Meal Service Open — Not Confirmed'}

                    </div>
                )

            ) : !declarationOpen ? (
                <div className="flex items-center
                justify-center gap-2 bg-amber-50
                text-amber-700 rounded-xl py-3 text-sm">

                    <Lock size={16} />

                    Selection Locked — Awaiting Service

                </div>

            ) : (

                <div className="grid grid-cols-2 gap-3">

                    <button
                        onClick={() =>
                            setMealStatus(meal.id, 'eating')
                        }
                        className={`py-3 rounded-xl font-semibold
                        text-sm cursor-pointer transition ${
                            status === 'eating'
                                ? 'bg-primary text-white'
                                : 'bg-green-50 text-green-700 hover:bg-green-100'
                        }`}
                    >
                        I Am Eating
                    </button>

                    <button
                        onClick={() =>
                            setMealStatus(meal.id, 'skipping')
                        }
                        className={`py-3 rounded-xl font-semibold
                        text-sm cursor-pointer transition ${
                            status === 'skipping'
                                ? 'bg-red-500 text-white'
                                : 'bg-red-50 text-red-600 hover:bg-red-100'
                        }`}
                    >
                        I Am Skipping
                    </button>

                </div>

            )}

        </div>
    )
}
