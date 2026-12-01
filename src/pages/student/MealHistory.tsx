
import { useState } from 'react'

import {
    ArrowLeft,
    CalendarDays,
    CheckCircle2,
    Clock3,
    Leaf,
    Star,
    RefreshCw,
    Loader2,
    AlertCircle,
    TrendingUp,
    UserX,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { useMealHistory } from '../../hooks/useMealHistory'

import {
    calculateHistoryStats,
    getStartDate,
    getHistoryToday,
} from '../../lib/history'

import type { MealHistoryRecord } from '../../types'

type HistoryFilter = '7' | '30' | 'all'

const mealNames: Record<string, string> = {
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    dinner: 'Dinner',
}

const mealOrder: Record<string, number> = {
    breakfast: 0,
    lunch: 1,
    dinner: 2,
}

function formatDate(date: string): string {
    return new Date(
        `${date}T00:00:00Z`
    ).toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    })
}

function getRecordStatus(record: MealHistoryRecord) {
    if (record.checkedIn) {
        return {
            label: 'Checked In',
            color: 'bg-green-50 text-green-700',
            Icon: CheckCircle2,
        }
    }

    if (record.status === 'skipping') {
        return {
            label: 'Skipped',
            color: 'bg-purple-50 text-purple-700',
            Icon: Leaf,
        }
    }

    if (
        record.status === 'eating' &&
        record.phase === 'closed'
    ) {
        return {
            label: 'Missed',
            color: 'bg-red-50 text-red-700',
            Icon: UserX,
        }
    }

    if (record.status === 'eating') {
        return {
            label: record.mealDate < getHistoryToday()
                ? 'Attendance Unverified'
                : 'Confirmed',

            color: 'bg-blue-50 text-blue-700',
            Icon: Clock3,
        }
    }

    return {
        label: 'No Response',
        color: 'bg-gray-100 text-gray-600',
        Icon: Clock3,
    }
}

export default function MealHistory() {
    const navigate = useNavigate()

    const {
        records,
        loading,
        error,
        refresh,
    } = useMealHistory()

    const [filter, setFilter] =
        useState<HistoryFilter>('7')

    const filteredRecords = records.filter(record =>
        filter === 'all' ||
        record.mealDate >= getStartDate(Number(filter))
    )

    const stats =
        calculateHistoryStats(filteredRecords)

    const groupedRecords =
        filteredRecords.reduce<
            Record<string, MealHistoryRecord[]>
        >((groups, record) => {

            if (!groups[record.mealDate]) {
                groups[record.mealDate] = []
            }

            groups[record.mealDate].push(record)

            return groups

        }, {})

    const dates = Object.keys(groupedRecords)
        .sort((a, b) => b.localeCompare(a))

    const filters: {
        value: HistoryFilter
        label: string
    }[] = [
        { value: '7', label: '7 Days' },
        { value: '30', label: '30 Days' },
        { value: 'all', label: 'All Time' },
    ]

    const statCards = [
        {
            label: 'Meals Attended',
            value: stats.attended,
            Icon: CheckCircle2,
            color: 'text-green-600',
            bg: 'bg-green-50',
        },
        {
            label: 'Meals Skipped',
            value: stats.skipped,
            Icon: Leaf,
            color: 'text-purple-600',
            bg: 'bg-purple-50',
        },
        {
            label: 'Attendance Rate',
            value: stats.attendanceRate === null
                ? '—'
                : `${stats.attendanceRate}%`,
            Icon: TrendingUp,
            color: 'text-blue-600',
            bg: 'bg-blue-50',
        },
        {
            label: 'Average Rating Given',
            value: stats.averageRating === null
                ? '—'
                : `${stats.averageRating.toFixed(1)}/5`,
            Icon: Star,
            color: 'text-amber-600',
            bg: 'bg-amber-50',
        },
    ]

    return (
        <div className="min-h-screen bg-background p-5">

            <main className="max-w-3xl mx-auto">

                <button
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2
                    text-gray-500 mb-6 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <div className="flex items-center
                justify-between gap-3">

                    <div>
                        <h1 className="text-3xl font-bold">
                            Dining History
                        </h1>

                        <p className="text-gray-500 mt-2">
                            Track your meal participation over time.
                        </p>
                    </div>

                    <button
                        onClick={refresh}
                        disabled={loading}
                        aria-label="Refresh meal history"
                        className="p-3 rounded-xl bg-white
                        border border-gray-200 cursor-pointer
                        disabled:opacity-50"
                    >
                        <RefreshCw
                            size={20}
                            className={
                                loading
                                    ? 'animate-spin text-primary'
                                    : 'text-primary'
                            }
                        />
                    </button>

                </div>

                <div className="grid grid-cols-3 gap-2
                bg-gray-100 rounded-xl p-1 mt-6">

                    {filters.map(item => (
                        <button
                            key={item.value}
                            onClick={() => setFilter(item.value)}
                            className={`py-3 rounded-lg
                            text-sm font-semibold cursor-pointer
                            transition-colors ${
                                filter === item.value
                                    ? 'bg-white text-primary shadow-sm'
                                    : 'text-gray-500'
                            }`}
                        >
                            {item.label}
                        </button>
                    ))}

                </div>

                {loading ? (

                    <div className="flex flex-col items-center
                    justify-center py-20 gap-3">

                        <Loader2
                            size={32}
                            className="animate-spin text-primary"
                        />

                        <p className="text-sm text-gray-500">
                            Loading your meal history...
                        </p>

                    </div>

                ) : error ? (

                    <div className="bg-red-50
                    border border-red-200 rounded-2xl
                    p-5 mt-6">

                        <AlertCircle className="text-red-600" />

                        <p className="text-red-700 mt-3">
                            {error}
                        </p>

                        <button
                            onClick={refresh}
                            className="bg-red-600 text-white
                            rounded-lg px-4 py-2 mt-4
                            cursor-pointer"
                        >
                            Try Again
                        </button>

                    </div>

                ) : (

                    <>

                        <div className="grid grid-cols-2
                        gap-4 mt-6">

                            {statCards.map(
                                ({ label, value, Icon, color, bg }) => (

                                    <div
                                        key={label}
                                        className="bg-white border
                                        border-gray-200 rounded-2xl p-5"
                                    >

                                        <div className={`w-10 h-10
                                        rounded-xl flex items-center
                                        justify-center ${bg} ${color}`}>

                                            <Icon size={21} />

                                        </div>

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

                        <div className="bg-white border
                        border-gray-200 rounded-2xl p-4 mt-4">

                            <div className="flex justify-between
                            items-center gap-3">

                                <span className="text-sm text-gray-500">
                                    Confirmed meals
                                </span>

                                <span className="font-bold">
                                    {stats.confirmed}
                                </span>

                            </div>

                            <div className="flex justify-between
                            items-center gap-3 mt-3">

                                <span className="text-sm text-gray-500">
                                    Confirmed meals missed
                                </span>

                                <span className="font-bold text-red-600">
                                    {stats.missed}
                                </span>

                            </div>

                            <p className="text-xs text-gray-400 mt-3">
                                Attendance rate is calculated using
                                checked-in meals and confirmed meals
                                marked missed after service closure.
                            </p>

                        </div>

                        {dates.length === 0 ? (

                            <div className="bg-white border
                            border-gray-200 rounded-2xl p-8
                            mt-6 text-center">

                                <CalendarDays
                                    size={40}
                                    className="mx-auto text-gray-300"
                                />

                                <h2 className="font-bold mt-4">
                                    No Meal Records Yet
                                </h2>

                                <p className="text-sm text-gray-500 mt-2">
                                    Your meal participation will appear
                                    here once you start using MealCheck.
                                </p>

                            </div>

                        ) : (

                            <div className="space-y-6 mt-8">

                                {dates.map(date => (

                                    <section key={date}>

                                        <div className="flex
                                        items-center gap-2 mb-3">

                                            <CalendarDays
                                                size={20}
                                                className="text-primary"
                                            />

                                            <h2 className="font-bold
                                            text-base">

                                                {formatDate(date)}

                                            </h2>

                                        </div>

                                        <div className="space-y-3">

                                            {[...groupedRecords[date]]
                                                .sort((a, b) =>
                                                    (mealOrder[a.mealId] ?? 99) -
                                                    (mealOrder[b.mealId] ?? 99)
                                                )
                                                .map(record => {

                                                    const {
                                                        label,
                                                        color,
                                                        Icon,
                                                    } = getRecordStatus(record)

                                                    return (
                                                        <div
                                                            key={record.id}
                                                            className="bg-white
                                                            border border-gray-200
                                                            rounded-2xl p-4 flex
                                                            flex-wrap items-center
                                                            justify-between gap-3"
                                                        >

                                                            <div>

                                                                <h3 className="font-semibold">
                                                                    {mealNames[record.mealId]
                                                                        || record.mealId}
                                                                </h3>

                                                                {record.rating !== null && (

                                                                    <div className="flex
                                                                    items-center gap-1 mt-2">

                                                                        {[1, 2, 3, 4, 5].map(value => (

                                                                            <Star
                                                                                key={value}
                                                                                size={15}
                                                                                className={
                                                                                    value <= record.rating!
                                                                                        ? 'fill-yellow-400 text-yellow-400'
                                                                                        : 'text-gray-300'
                                                                                }
                                                                            />

                                                                        ))}

                                                                    </div>

                                                                )}

                                                            </div>

                                                            <span className={`flex
                                                            items-center gap-1
                                                            text-xs font-semibold
                                                            px-3 py-2 rounded-full
                                                            ${color}`}>

                                                                <Icon size={14} />

                                                                {label}

                                                            </span>

                                                        </div>
                                                    )
                                                })}

                                        </div>

                                    </section>

                                ))}

                            </div>

                        )}

                    </>

                )}

            </main>

        </div>
    )
}
