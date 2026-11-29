import {
    ArrowLeft,
    Bell,
    Lock,
    CheckCircle2,
    AlertTriangle,
    Clock,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { meals } from '../../data/meals'
import { useMeals } from '../../context/MealContext'

export default function Notifications() {
    const navigate = useNavigate()
    const { responses, getMealPhase } = useMeals()

    const notifications = meals.flatMap(meal => {
        const response = responses.find(
            r => r.mealId === meal.id
        )

        const phase = getMealPhase(meal.id)

        if (response?.checkedIn) {
            return [{
                id: meal.id,
                title: 'Successful Check-In',
                message: `Your attendance for ${meal.type.toLowerCase()} has been recorded.`,
                Icon: CheckCircle2,
                color: 'text-green-700',
                bg: 'bg-green-50',
            }]
        }

        if (
            phase === 'closed' &&
            response?.status === 'eating'
        ) {
            return [{
                id: meal.id,
                title: 'Missed Meal',
                message: `You confirmed ${meal.type.toLowerCase()} but did not check in.`,
                Icon: AlertTriangle,
                color: 'text-red-700',
                bg: 'bg-red-50',
            }]
        }

        if (phase === 'closed') {
            return [{
                id: meal.id,
                title: 'Meal Service Closed',
                message: `${meal.type} service has ended.`,
                Icon: Clock,
                color: 'text-gray-600',
                bg: 'bg-gray-100',
            }]
        }

        if (phase === 'locked') {
            return [{
                id: meal.id,
                title: 'Meal Response Locked',
                message: `Your ${meal.type.toLowerCase()} declaration can no longer be modified.`,
                Icon: Lock,
                color: 'text-gray-600',
                bg: 'bg-gray-100',
            }]
        }

        if (response?.status === 'pending') {
            return [{
                id: meal.id,
                title: 'Meal Declaration Pending',
                message: `Please declare your ${meal.type.toLowerCase()} preference before ${meal.cutoff}.`,
                Icon: AlertTriangle,
                color: 'text-amber-700',
                bg: 'bg-amber-50',
            }]
        }

        return []
    })

    return (
        <div className="min-h-screen bg-background p-5">

            <main className="max-w-lg mx-auto space-y-5">

                <button
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2
                    text-gray-500 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <div className="flex items-center gap-3">
                    <Bell className="text-primary" />

                    <h1 className="text-2xl font-bold">
                        Notifications
                    </h1>
                </div>

                <p className="text-xs text-gray-400 uppercase
                tracking-wider font-semibold">
                    Current Meal Alerts
                </p>

                {notifications.length === 0 && (
                    <div className="bg-white rounded-2xl
                    border border-gray-200 p-8 text-center
                    text-gray-500">
                        You're all caught up!
                    </div>
                )}

                {notifications.map(item => (
                    <div
                        key={item.id}
                        className={`${item.bg} ${item.color}
                        rounded-xl p-4 flex gap-3`}
                    >
                        <item.Icon
                            size={21}
                            className="shrink-0"
                        />

                        <div>
                            <h3 className="font-semibold text-sm">
                                {item.title}
                            </h3>

                            <p className="text-xs mt-2 leading-relaxed">
                                {item.message}
                            </p>
                        </div>
                    </div>
                ))}

            </main>
        </div>
    )
}