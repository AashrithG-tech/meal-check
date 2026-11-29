import {
    Coffee,
    Sun,
    Moon,
    Clock,
    CheckCircle2,
    XCircle,
    AlertCircle,
    Lock,
} from 'lucide-react'

import type { Meal } from '../types'
import { useMeals } from '../context/MealContext'

export default function MealCard({ meal }: { meal: Meal }) {
    const {
        getMealStatus,
        setMealStatus,
        responses,
        getMealPhase,
    } = useMeals()

    const phase = getMealPhase(meal.id)

    const status = getMealStatus(meal.id)

    const checkedIn = responses.find(
        response => response.mealId === meal.id
    )?.checkedIn

    const Icon =
        meal.type === 'Breakfast'
            ? Coffee
            : meal.type === 'Lunch'
                ? Sun
                : Moon

    return (
        <div className="bg-white rounded-2xl border
        border-gray-200 p-5 shadow-sm">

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
                            {meal.time}
                        </p>
                    </div>
                </div>

                {status === 'eating' && (
                    <span className="flex items-center gap-1
                    bg-green-50 text-green-700 text-xs
                    px-2 py-1 rounded-full font-semibold">
                        <CheckCircle2 size={13} />
                        Eating
                    </span>
                )}

                {status === 'skipping' && (
                    <span className="flex items-center gap-1
                    bg-red-50 text-red-600 text-xs
                    px-2 py-1 rounded-full font-semibold">
                        <XCircle size={13} />
                        Skipping
                    </span>
                )}

                {status === 'pending' && (
                    <span className="flex items-center gap-1
                    bg-amber-50 text-amber-700 text-xs
                    px-2 py-1 rounded-full font-semibold">
                        <AlertCircle size={13} />
                        Pending
                    </span>
                )}

            </div>

            <h4 className="font-semibold mb-3">
                {meal.name}
            </h4>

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

            <div className="flex items-center gap-2
            text-xs text-gray-500 mb-4">
                <Clock size={14} />
                Selection cutoff: {meal.cutoff}
            </div>

            {meal.locked || checkedIn || phase !== 'open' ? (
                <div className="flex items-center
                justify-center gap-2 bg-gray-100
                text-gray-500 rounded-xl py-3 text-sm">

                    <Lock size={16} />

                    {checkedIn
                        ? 'Attendance verified'
                        : phase === 'closed'
                            ? 'Meal Service Closed'
                            : 'Selection Locked'}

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