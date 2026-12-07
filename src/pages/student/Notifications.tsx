import {
    ArrowLeft,
    Bell,
    Clock,
    CheckCircle2,
    CalendarClock,
    Loader2,
    Utensils,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { useMeals } from '../../context/MealContext'
import { meals } from '../../data/meals'

type ReminderType =
    | 'declaration'
    | 'attendance'
    | 'confirmed'
    | 'closed'

interface MealReminder {
    id: string
    type: ReminderType
    title: string
    message: string
    action: string
    route: string
}

function formatTime(value: string): string {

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

export default function Notifications() {

    const navigate = useNavigate()

    const {
        responses,
        schedules,
        ready,
        getMealPhase,
        isAttendanceOpen,
    } = useMeals()

    const reminders: MealReminder[] = []

    if (ready) {

        for (const meal of meals) {

            const schedule = schedules[meal.id]

            const response = responses.find(
                row => row.mealId === meal.id
            )

            if (!schedule || !response) continue

            const phase = getMealPhase(meal.id)

            // Remind students to declare meals.

            if (
                phase === 'open' &&
                response.status === 'pending'
            ) {

                reminders.push({

                    id: `${schedule.session_id}-declaration`,

                    type: 'declaration',

                    title: `Confirm your ${meal.type.toLowerCase()}`,

                    message:
                        `Declare whether you are eating or skipping before ${
                            formatTime(schedule.declaration_cutoff)
                        } to help your hostel plan meal quantities.`,

                    action: 'Declare Meal',

                    route: '/student',

                })

                continue
            }

            // Remind confirmed students to check in.

            if (
                response.status === 'eating' &&
                !response.checkedIn &&
                isAttendanceOpen(meal.id)
            ) {

                reminders.push({

                    id: `${schedule.session_id}-attendance`,

                    type: 'attendance',

                    title: `${meal.type} attendance is open`,

                    message:
                        `Your meal is confirmed. Record your attendance before ${
                            formatTime(schedule.service_end)
                        }.`,

                    action: 'Check In',

                    route: '/student/check-in',

                })

                continue
            }

            // Show upcoming confirmed meals.

            if (
                response.status === 'eating' &&
                !response.checkedIn &&
                phase !== 'closed'
            ) {

                reminders.push({

                    id: `${schedule.session_id}-confirmed`,

                    type: 'confirmed',

                    title: `${meal.type} confirmed`,

                    message:
                        `Your declaration has been recorded. Meal service is scheduled from ${
                            formatTime(schedule.service_start)
                        } to ${
                            formatTime(schedule.service_end)
                        }.`,

                    action: 'View Schedule',

                    route: '/student',

                })

                continue
            }

            // Inform students about missed declaration deadlines.

            if (
                response.status === 'pending' &&
                phase !== 'open'
            ) {

                reminders.push({

                    id: `${schedule.session_id}-closed`,

                    type: 'closed',

                    title: `${meal.type} declarations closed`,

                    message:
                        'The declaration deadline has passed. Remember to confirm or skip your upcoming meals before their deadlines.',

                    action: 'View Schedule',

                    route: '/student',

                })
            }
        }
    }

    const priority: Record<ReminderType, number> = {
        attendance: 0,
        declaration: 1,
        confirmed: 2,
        closed: 3,
    }

    reminders.sort(
        (a, b) => priority[a.type] - priority[b.type]
    )

    const actionableCount = reminders.filter(
        reminder =>
            reminder.type === 'attendance' ||
            reminder.type === 'declaration'
    ).length

    const styles = {

        declaration: {
            Icon: Clock,
            color: 'text-amber-600',
            background: 'bg-amber-50',
        },

        attendance: {
            Icon: Utensils,
            color: 'text-green-600',
            background: 'bg-green-50',
        },

        confirmed: {
            Icon: CheckCircle2,
            color: 'text-blue-600',
            background: 'bg-blue-50',
        },

        closed: {
            Icon: CalendarClock,
            color: 'text-gray-500',
            background: 'bg-gray-100',
        },

    }

    return (

        <div className="min-h-screen bg-background p-5">

            <main className="max-w-lg mx-auto">

                <button
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2 text-gray-500 mb-6 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <div className="flex items-center justify-between">

                    <div>

                        <h1 className="text-3xl font-bold">
                            Notifications
                        </h1>

                        <p className="text-sm text-gray-500 mt-2">
                            Stay updated with your meal schedule.
                        </p>

                    </div>

                    <div className="w-12 h-12 bg-green-50 text-primary rounded-2xl flex items-center justify-center">
                        <Bell size={24} />
                    </div>

                </div>

                {ready && actionableCount > 0 && (

                    <div className="bg-green-50 border border-green-200 rounded-2xl p-4 mt-6">

                        <p className="text-sm font-semibold text-green-700">

                            {actionableCount} meal {
                            actionableCount === 1
                                ? 'reminder needs'
                                : 'reminders need'
                        } your attention

                        </p>

                    </div>

                )}

                <section className="mt-7 space-y-4">

                    {!ready ? (

                        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">

                            <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto" />

                            <p className="text-sm text-gray-500 mt-4">
                                Loading meal reminders...
                            </p>

                        </div>

                    ) : reminders.length === 0 ? (

                        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">

                            <CheckCircle2 className="w-12 h-12 text-primary mx-auto" />

                            <h2 className="font-bold text-xl mt-4">
                                You're all caught up!
                            </h2>

                            <p className="text-sm text-gray-500 mt-2">
                                No meal reminders at the moment.
                                Check back when your hostel's
                                meal schedule updates.
                            </p>

                            <button
                                onClick={() => navigate('/student')}
                                className="bg-primary text-white rounded-xl px-5 py-3 mt-6 font-semibold text-sm"
                            >
                                View Schedule
                            </button>

                        </div>

                    ) : (

                        reminders.map(reminder => {

                            const {
                                Icon,
                                color,
                                background,
                            } = styles[reminder.type]

                            return (

                                <article
                                    key={reminder.id}
                                    className="bg-white border border-gray-200 rounded-2xl p-5"
                                >

                                    <div className="flex gap-4">

                                        <div className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center ${background} ${color}`}>

                                            <Icon size={22} />

                                        </div>

                                        <div className="flex-1 min-w-0">

                                            <h2 className="font-semibold">

                                                {reminder.title}

                                            </h2>

                                            <p className="text-sm text-gray-500 leading-relaxed mt-2">

                                                {reminder.message}

                                            </p>

                                            <button
                                                onClick={() =>
                                                    navigate(reminder.route)
                                                }
                                                className="text-primary text-sm font-semibold mt-4 cursor-pointer"
                                            >

                                                {reminder.action}

                                            </button>

                                        </div>

                                    </div>

                                </article>

                            )
                        })

                    )}

                </section>

                <p className="text-xs text-center text-gray-400 leading-relaxed mt-8">

                    Reminders are generated from your hostel's
                    current meal schedule and declarations.
                    Push notifications are not enabled yet.

                </p>

            </main>

        </div>

    )
}