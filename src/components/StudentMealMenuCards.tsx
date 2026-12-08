import { useEffect, useState } from 'react'

import { supabase } from '../lib/supabase'
import { useMeals } from '../context/MealContext'

import MealCard from './MealCard'

import type { Meal } from '../types'

interface Props {
    availableMeals: Meal[]
}

interface MenuSnapshot {
    id: string
    menu_title: string | null
    menu_items: string[] | null
}

export default function StudentMealMenuCards({
                                                 availableMeals,
                                             }: Props) {

    const { schedules } = useMeals()

    const [snapshots, setSnapshots] =
        useState<MenuSnapshot[]>([])

    const [loadedKey, setLoadedKey] = useState('')
    const [errorKey, setErrorKey] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)

    const sessionKey = availableMeals
        .map(meal => schedules[meal.id]?.session_id)
        .filter((id): id is string => Boolean(id))
        .sort()
        .join(',')

    const loading =
        loadedKey !== sessionKey &&
        errorKey !== sessionKey

    useEffect(() => {

        let active = true

        setSnapshots([])
        setLoadedKey('')
        setErrorKey('')

        if (!sessionKey) return

        async function loadMenus() {

            try {

                const sessionIds = sessionKey.split(',')

                const { data, error } = await supabase
                    .from('hostel_meal_sessions')
                    .select('id, menu_title, menu_items')
                    .in('id', sessionIds)

                if (error) throw error

                if (!active) return

                setSnapshots((data ?? []) as MenuSnapshot[])
                setLoadedKey(sessionKey)

            } catch (error) {

                console.error('Student menu error:', error)

                if (active) {
                    setErrorKey(sessionKey)
                }

            }
        }

        void loadMenus()

        return () => {
            active = false
        }

    }, [sessionKey, refreshKey])

    return (

        <>

            {errorKey === sessionKey && (

                <div className="bg-amber-50 text-amber-700 rounded-xl p-3 text-sm mb-4">

                    Menu details could not be loaded.
                    Meal declarations remain available.

                    <button
                        type="button"
                        onClick={() =>
                            setRefreshKey(previous => previous + 1)
                        }
                        className="ml-2 font-semibold underline"
                    >
                        Retry
                    </button>

                </div>

            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

                {availableMeals.map(meal => {

                    const sessionId =
                        schedules[meal.id]?.session_id

                    const snapshot =
                        loadedKey === sessionKey
                            ? snapshots.find(
                                row => row.id === sessionId
                            )
                            : undefined

                    const updatedMeal: Meal = {

                        ...meal,

                        name:
                            snapshot?.menu_title ||
                            (
                                loading
                                    ? 'Loading menu...'
                                    : errorKey === sessionKey
                                        ? 'Menu unavailable'
                                        : 'Menu not published'
                            ),

                        items:
                            snapshot?.menu_items ?? [],

                    }

                    return (

                        <MealCard
                            key={sessionId || meal.id}
                            meal={updatedMeal}
                        />

                    )
                })}

            </div>

        </>
    )
}