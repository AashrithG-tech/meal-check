import {
    Lock,
    Unlock,
    Clock,
    Settings2,
} from 'lucide-react'

import { useMeals } from '../context/MealContext'
import { meals } from '../data/meals'

export default function MealControls() {
    const { getMealPhase, setMealPhase } = useMeals()

    return (
        <section className="bg-white border border-gray-200
        rounded-2xl p-6 space-y-5">

            <div className="flex items-center gap-3">
                <Settings2 className="text-primary" />

                <div>
                    <h2 className="text-xl font-bold">
                        Meal Service Controls
                    </h2>

                    <p className="text-sm text-gray-500">
                        Manage declaration and attendance windows.
                    </p>
                </div>
            </div>

            <div className="bg-amber-50 text-amber-700
            rounded-xl p-3 text-xs">
                Manual controls for prototype demonstration.
            </div>

            <div className="grid md:grid-cols-3 gap-4">

                {meals.map(meal => {
                    const phase = getMealPhase(meal.id)

                    return (
                        <div
                            key={meal.id}
                            className="border border-gray-200
                            rounded-xl p-4"
                        >
                            <div className="flex items-center
                            justify-between gap-2">

                                <h3 className="font-bold">
                                    {meal.type}
                                </h3>

                                <span className={`capitalize text-xs
                                font-semibold px-3 py-1 rounded-full ${
                                    phase === 'open'
                                        ? 'bg-green-50 text-green-700'
                                        : phase === 'locked'
                                            ? 'bg-amber-50 text-amber-700'
                                            : 'bg-gray-100 text-gray-600'
                                }`}>
                                    {phase}
                                </span>

                            </div>

                            <p className="text-sm text-gray-500 mt-2">
                                {meal.name}
                            </p>

                            <div className="space-y-2 mt-5">

                                <button
                                    onClick={() =>
                                        setMealPhase(meal.id, 'open')
                                    }
                                    disabled={phase === 'open'}
                                    className="w-full flex items-center
                                    justify-center gap-2 bg-green-50
                                    text-green-700 rounded-lg py-2
                                    text-sm cursor-pointer
                                    disabled:opacity-40"
                                >
                                    <Unlock size={16} />
                                    Open Responses
                                </button>

                                <button
                                    onClick={() =>
                                        setMealPhase(meal.id, 'locked')
                                    }
                                    disabled={phase === 'locked'}
                                    className="w-full flex items-center
                                    justify-center gap-2 bg-amber-50
                                    text-amber-700 rounded-lg py-2
                                    text-sm cursor-pointer
                                    disabled:opacity-40"
                                >
                                    <Lock size={16} />
                                    Lock Responses
                                </button>

                                <button
                                    onClick={() =>
                                        setMealPhase(meal.id, 'closed')
                                    }
                                    disabled={phase === 'closed'}
                                    className="w-full flex items-center
                                    justify-center gap-2 bg-gray-100
                                    text-gray-700 rounded-lg py-2
                                    text-sm cursor-pointer
                                    disabled:opacity-40"
                                >
                                    <Clock size={16} />
                                    Close Meal Service
                                </button>

                            </div>
                        </div>
                    )
                })}

            </div>
        </section>
    )
}