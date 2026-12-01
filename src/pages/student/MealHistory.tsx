import {
    ArrowLeft,
    CalendarDays,
    CheckCircle2,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { meals } from '../../data/meals'
import { useMeals } from '../../context/MealContext'

export default function MealHistory() {
    const navigate = useNavigate()
    const { responses } = useMeals()

    const confirmed = responses.filter(
        response => response.status === 'eating'
    ).length

    const attended = responses.filter(
        response => response.checkedIn
    ).length

    const skipped = responses.filter(
        response => response.status === 'skipping'
    ).length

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

                <h1 className="text-3xl font-bold">
                    Dining History
                </h1>

                <p className="text-gray-500 mt-2">
                    Track your meal participation.
                </p>

                <div className="grid grid-cols-2 gap-4 mt-6">

                    <div className="bg-white border border-gray-200
                    rounded-2xl p-5">

                        <p className="text-sm text-gray-500">
                            Confirmed Meals Attended
                        </p>

                        <p className="text-3xl font-bold
                        text-primary mt-2">
                            {attended}/{confirmed}
                        </p>

                    </div>

                    <div className="bg-white border border-gray-200
                    rounded-2xl p-5">

                        <p className="text-sm text-gray-500">
                            Meals Skipped
                        </p>

                        <p className="text-3xl font-bold
                        text-purple-600 mt-2">
                            {skipped}
                        </p>

                    </div>

                </div>

                <div className="flex items-center gap-2 mt-8 mb-4">
                    <CalendarDays className="text-primary" />

                    <h2 className="font-bold text-xl">
                        Current Demo Day
                    </h2>
                </div>

                <div className="space-y-3">

                    {meals.map(meal => {
                        const response = responses.find(
                            item => item.mealId === meal.id
                        )

                        const label = response?.checkedIn
                            ? 'Checked In'
                            : response?.status === 'eating'
                                ? 'Confirmed'
                                : response?.status === 'skipping'
                                    ? 'Skipped'
                                    : 'Pending'

                        return (
                            <div
                                key={meal.id}
                                className="bg-white border
                                border-gray-200 rounded-2xl p-5
                                flex items-center justify-between gap-3"
                            >
                                <div>
                                    <h3 className="font-semibold">
                                        {meal.type}: {meal.name}
                                    </h3>

                                    <p className="text-xs
                                    text-gray-500 mt-2">
                                        {meal.time}
                                    </p>
                                </div>

                                <span className={`flex items-center
                                gap-1 text-xs font-semibold
                                px-3 py-2 rounded-full ${
                                    response?.checkedIn
                                        ? 'bg-green-50 text-green-700'
                                        : 'bg-gray-100 text-gray-600'
                                }`}>
                                    {response?.checkedIn && (
                                        <CheckCircle2 size={14} />
                                    )}
                                    {label}
                                </span>
                                <h1>Our new deployment</h1>
                            </div>
                        )
                    })}

                </div>

            </main>
        </div>
    )
}