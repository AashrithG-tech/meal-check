import {
    ArrowLeft,
    Clock,
    Utensils,
    Loader2,
    CheckCircle2,
    CalendarDays,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import { useMeals } from '../../context/MealContext'
import { meals } from '../../data/meals'

import NotificationCentre from '../../components/NotificationCentre'

interface MealAction {
    id: string
    type: 'declaration' | 'attendance'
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

    const actions: MealAction[] = []

    if (ready) {

        for (const meal of meals) {

            const schedule = schedules[meal.id]

            const response = responses.find(
                row => row.mealId === meal.id
            )

            if (!schedule || !response) continue

            const phase = getMealPhase(meal.id)

            // Attendance requires a confirmed meal,
            // an open service window and no previous check-in.

            if (
                response.status === 'eating' &&
                !response.checkedIn &&
                isAttendanceOpen(meal.id)
            ) {

                actions.push({

                    id: `${schedule.session_id}-attendance`,

                    type: 'attendance',

                    title: `${meal.type} attendance is open`,

                    message:
                        `Scan the live mess QR before ${
                            formatTime(schedule.service_end)
                        } to record your attendance.`,

                    action: 'Scan Attendance QR',

                    route: '/student/check-in',

                })

                continue

            }

            // Remind students about open declarations.

            if (
                phase === 'open' &&
                response.status === 'pending'
            ) {

                actions.push({

                    id: `${schedule.session_id}-declaration`,

                    type: 'declaration',

                    title: `Confirm your ${meal.type.toLowerCase()}`,

                    message:
                        `Declare whether you are eating or skipping before ${
                            formatTime(schedule.declaration_cutoff)
                        }.`,

                    action: 'Declare Meal',

                    route: '/student',

                })

            }

        }

    }

    // Prioritize attendance over meal declarations.

    actions.sort((a, b) => {

        const priority = {
            attendance: 0,
            declaration: 1,
        }

        return priority[a.type] - priority[b.type]

    })

    return (

        <div className="min-h-screen bg-background p-5">

            <main className="max-w-lg mx-auto space-y-6">

                <button
                    type="button"
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2 text-gray-500 cursor-pointer"
                >

                    <ArrowLeft size={20} />

                    Back to Schedule

                </button>

                {/* Page introduction */}

                <div>

                    <h1 className="text-3xl font-bold">

                        Meal Updates

                    </h1>

                    <p className="text-sm text-gray-500 mt-2 leading-relaxed">

                        Stay updated with your meal deadlines,
                        attendance reminders and hostel notifications.

                    </p>

                </div>

                {/* Live actionable meal reminders */}

                <section className="space-y-3">

                    <div className="flex items-center justify-between gap-3">

                        <div className="flex items-center gap-2">

                            <CalendarDays
                                size={20}
                                className="text-primary"
                            />

                            <h2 className="font-bold text-lg">

                                Today's Actions

                            </h2>

                        </div>

                        {ready && actions.length > 0 && (

                            <span className="bg-amber-50 text-amber-700 text-xs font-semibold px-3 py-1 rounded-full">

                                {actions.length} pending

                            </span>

                        )}

                    </div>

                    {!ready ? (

                        <div className="bg-white border border-gray-200 rounded-2xl p-6 text-center">

                            <Loader2
                                className="animate-spin text-primary mx-auto"
                                size={26}
                            />

                            <p className="text-sm text-gray-500 mt-3">

                                Synchronizing meal actions...

                            </p>

                        </div>

                    ) : actions.length === 0 ? (

                        <div className="bg-green-50 border border-green-100 rounded-2xl p-5 flex items-center gap-3">

                            <CheckCircle2
                                size={26}
                                className="text-primary shrink-0"
                            />

                            <div>

                                <p className="font-semibold text-sm text-green-700">

                                    No pending meal actions

                                </p>

                                <p className="text-xs text-gray-500 mt-1">

                                    You're up to date with your current meals.

                                </p>

                            </div>

                        </div>

                    ) : (

                        actions.map(action => {

                            const isAttendance =
                                action.type === 'attendance'

                            const Icon =
                                isAttendance ? Utensils : Clock

                            return (

                                <article
                                    key={action.id}
                                    className="bg-white border border-gray-200 rounded-2xl p-4"
                                >

                                    <div className="flex items-start gap-3">

                                        <div className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center ${
                                            isAttendance
                                                ? 'bg-green-50 text-primary'
                                                : 'bg-amber-50 text-amber-600'
                                        }`}>

                                            <Icon size={22} />

                                        </div>

                                        <div className="flex-1 min-w-0">

                                            <h3 className="font-semibold text-sm">

                                                {action.title}

                                            </h3>

                                            <p className="text-sm text-gray-500 mt-2 leading-relaxed">

                                                {action.message}

                                            </p>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    navigate(action.route)
                                                }
                                                className="text-primary text-sm font-semibold mt-3 cursor-pointer"
                                            >

                                                {action.action}

                                            </button>

                                        </div>

                                    </div>

                                </article>

                            )

                        })

                    )}

                </section>

                {/* Persistent server-generated notifications */}

                <NotificationCentre />

                {/* Navigation shortcut */}

                <button
                    type="button"
                    onClick={() => navigate('/student')}
                    className="w-full bg-primary text-white font-semibold rounded-xl py-3 cursor-pointer"
                >

                    View Meal Schedule

                </button>

                <p className="text-xs text-gray-400 text-center leading-relaxed pb-5">

                    Today's actions reflect your current meal status.
                    Notification read status is saved to your account.
                    Background push notifications are not enabled yet.

                </p>

            </main>

        </div>
    )
}