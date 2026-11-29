import {
    createContext,
    useContext,
    useState,
    useEffect,
} from 'react'

import type { ReactNode } from 'react'

import type {
    MealResponse,
    MealStatus,
    MealPhase,
} from '../types'

import { meals } from '../data/meals'

interface MealContextType {
    responses: MealResponse[]
    phases: Record<string, MealPhase>
    setMealStatus: (mealId: string, status: MealStatus) => void
    getMealStatus: (mealId: string) => MealStatus
    getMealPhase: (mealId: string) => MealPhase
    setMealPhase: (mealId: string, phase: MealPhase) => void
    checkIn: (mealId: string) => void
    resetResponses: () => void
}

const MealContext = createContext<MealContextType | undefined>(
    undefined
)

const STORAGE_KEY = 'mealcheck-responses'
const PHASE_KEY = 'mealcheck-phases'

function initialResponses(): MealResponse[] {
    return meals.map(meal => ({
        mealId: meal.id,
        status: 'pending',
        checkedIn: false,
    }))
}

function initialPhases(): Record<string, MealPhase> {
    return Object.fromEntries(
        meals.map(meal => [meal.id, 'open'])
    )
}

export function MealProvider({
                                 children,
                             }: {
    children: ReactNode
}) {
    const [responses, setResponses] = useState<MealResponse[]>(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY)

            return saved
                ? JSON.parse(saved)
                : initialResponses()
        } catch {
            return initialResponses()
        }
    })

    const [phases, setPhases] = useState<Record<string, MealPhase>>(
        () => {
            try {
                const saved = localStorage.getItem(PHASE_KEY)

                return saved
                    ? JSON.parse(saved)
                    : initialPhases()
            } catch {
                return initialPhases()
            }
        }
    )

    useEffect(() => {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(responses)
        )
    }, [responses])

    useEffect(() => {
        localStorage.setItem(
            PHASE_KEY,
            JSON.stringify(phases)
        )
    }, [phases])

    function getMealPhase(mealId: string): MealPhase {
        return phases[mealId] ?? 'open'
    }

    function setMealPhase(
        mealId: string,
        phase: MealPhase
    ) {
        if (!meals.some(meal => meal.id === mealId)) return

        setPhases(previous => ({
            ...previous,
            [mealId]: phase,
        }))
    }

    function setMealStatus(
        mealId: string,
        status: MealStatus
    ) {
        const meal = meals.find(m => m.id === mealId)

        if (
            !meal ||
            meal.locked ||
            getMealPhase(mealId) !== 'open'
        ) return

        setResponses(previous =>
            previous.map(response =>
                response.mealId === mealId &&
                !response.checkedIn
                    ? { ...response, status }
                    : response
            )
        )
    }

    function getMealStatus(mealId: string): MealStatus {
        return responses.find(
            response => response.mealId === mealId
        )?.status ?? 'pending'
    }

    function checkIn(mealId: string) {
        if (getMealPhase(mealId) === 'closed') return

        setResponses(previous =>
            previous.map(response =>
                response.mealId === mealId &&
                response.status === 'eating' &&
                !response.checkedIn
                    ? { ...response, checkedIn: true }
                    : response
            )
        )
    }

    function resetResponses() {
        localStorage.removeItem('mealcheck-feedback')
        setResponses(initialResponses())
        setPhases(initialPhases())
    }

    return (
        <MealContext.Provider
            value={{
                responses,
                phases,
                setMealStatus,
                getMealStatus,
                getMealPhase,
                setMealPhase,
                checkIn,
                resetResponses,
            }}
        >
            {children}
        </MealContext.Provider>
    )
}

export function useMeals() {
    const context = useContext(MealContext)

    if (!context) {
        throw new Error(
            'useMeals must be used inside MealProvider'
        )
    }

    return context
}