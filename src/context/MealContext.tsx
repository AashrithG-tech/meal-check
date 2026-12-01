
import {
    createContext,
    useContext,
    useState,
    useEffect,
    useRef,
} from 'react'

import type { ReactNode } from 'react'

import type {
    MealResponse,
    MealStatus,
    MealPhase,
} from '../types'

import { meals } from '../data/meals'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'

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

function getToday(): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date())
}

export function MealProvider({
                                 children,
                             }: {
    children: ReactNode
}) {
    const { user, profile } = useAuth()

    const userId = user?.id
    const role = profile?.role

    const [responses, setResponses] =
        useState<MealResponse[]>(initialResponses)

    const [phases, setPhases] =
        useState<Record<string, MealPhase>>(initialPhases)

    const [studentId, setStudentId] =
        useState<string | null>(null)

    const [ready, setReady] = useState(false)
    const [syncError, setSyncError] = useState('')

    const busy = useRef(false)
    const version = useRef(0)

    const refreshRef = useRef<() => Promise<void>>(
        async () => {}
    )

    // Load database records and synchronize automatically

    useEffect(() => {
        let active = true
        let fetching = false
        let targetId: string | null = null

        version.current++

        setReady(false)
        setStudentId(null)
        setResponses(initialResponses())
        setPhases(initialPhases())
        setSyncError('')

        if (!userId || !role) return

        async function refresh() {
            if (!active || fetching || busy.current) return

            fetching = true
            const currentVersion = version.current

            try {
                if (!targetId) {
                    if (role === 'student') {
                        targetId = userId!
                    } else {
                        const { data, error } = await supabase
                            .from('profiles')
                            .select('id')
                            .eq('student_id', 'MC-2024-098')
                            .single()

                        if (error) throw error

                        targetId = data.id
                    }
                }

                const today = getToday()

                const [responseResult, phaseResult] =
                    await Promise.all([
                        supabase
                            .from('meal_responses')
                            .select('meal_id, status, checked_in')
                            .eq('student_id', targetId)
                            .eq('meal_date', today),

                        supabase
                            .from('meal_phases')
                            .select('meal_id, phase')
                            .eq('meal_date', today),
                    ])

                if (responseResult.error) {
                    throw responseResult.error
                }

                if (phaseResult.error) {
                    throw phaseResult.error
                }

                if (
                    !active ||
                    currentVersion !== version.current
                ) return

                const nextResponses = initialResponses()

                for (const row of responseResult.data ?? []) {
                    const response = nextResponses.find(
                        item => item.mealId === row.meal_id
                    )

                    if (response) {
                        response.status = row.status as MealStatus
                        response.checkedIn = row.checked_in
                    }
                }

                const nextPhases = initialPhases()

                for (const row of phaseResult.data ?? []) {
                    nextPhases[row.meal_id] =
                        row.phase as MealPhase
                }

                setStudentId(targetId)
                setResponses(nextResponses)
                setPhases(nextPhases)
                setReady(true)
                setSyncError('')

            } catch (error) {
                console.error('Meal synchronization error:', error)

                if (active) {
                    setReady(false)
                    setSyncError(
                        'Unable to synchronize meal data. Retrying...'
                    )
                }
            } finally {
                fetching = false
            }
        }

        refreshRef.current = refresh

        void refresh()

        const interval = window.setInterval(() => {
            void refresh()
        }, 3000)

        return () => {
            active = false
            version.current++
            window.clearInterval(interval)
            refreshRef.current = async () => {}
        }

    }, [userId, role])

    // Run database mutations safely

    async function mutate(
        operation: () => Promise<void>
    ) {
        if (busy.current) return

        if (!ready) {
            alert('Meal data is still loading. Please try again.')
            return
        }

        busy.current = true
        version.current++

        try {
            await operation()
        } catch (error) {
            console.error('Meal update error:', error)
            alert('Unable to update meal data. Please try again.')
        } finally {
            busy.current = false
            await refreshRef.current()
        }
    }

    function getMealPhase(mealId: string): MealPhase {
        return phases[mealId] ?? 'open'
    }

    function getMealStatus(mealId: string): MealStatus {
        return responses.find(
            response => response.mealId === mealId
        )?.status ?? 'pending'
    }

    // Student: declare eating or skipping

    async function setMealStatus(
        mealId: string,
        status: MealStatus
    ) {
        if (role !== 'student' || !userId) return

        const meal = meals.find(m => m.id === mealId)

        if (!meal || meal.locked) return

        if (getMealPhase(mealId) !== 'open') return

        const response = responses.find(
            r => r.mealId === mealId
        )

        if (response?.checkedIn) return

        await mutate(async () => {
            const today = getToday()

            const { data: phase, error: phaseError } =
                await supabase
                    .from('meal_phases')
                    .select('phase')
                    .eq('meal_id', mealId)
                    .eq('meal_date', today)
                    .maybeSingle()

            if (phaseError) throw phaseError

            if (phase && phase.phase !== 'open') {
                throw new Error('Responses are locked')
            }

            const { error: insertError } = await supabase
                .from('meal_responses')
                .upsert(
                    {
                        student_id: userId,
                        meal_id: mealId,
                        meal_date: today,
                        status,
                        checked_in: false,
                    },
                    {
                        onConflict: 'student_id,meal_id,meal_date',
                        ignoreDuplicates: true,
                    }
                )

            if (insertError) throw insertError

            const { error } = await supabase
                .from('meal_responses')
                .update({
                    status,
                    updated_at: new Date().toISOString(),
                })
                .eq('student_id', userId)
                .eq('meal_id', mealId)
                .eq('meal_date', today)
                .eq('checked_in', false)

            if (error) throw error
        })
    }

    // Administrator: control meal service phases

    async function setMealPhase(
        mealId: string,
        phase: MealPhase
    ) {
        if (role !== 'admin' || !userId) return

        if (!meals.some(meal => meal.id === mealId)) return

        await mutate(async () => {
            const { error } = await supabase
                .from('meal_phases')
                .upsert(
                    {
                        meal_id: mealId,
                        meal_date: getToday(),
                        phase,
                        updated_by: userId,
                        updated_at: new Date().toISOString(),
                    },
                    {
                        onConflict: 'meal_id,meal_date',
                    }
                )

            if (error) throw error
        })
    }

    // Student: mark attendance

    async function checkIn(mealId: string) {
        if (role !== 'student' || !userId) return

        if (getMealPhase(mealId) === 'closed') return

        const response = responses.find(
            r => r.mealId === mealId
        )

        if (
            !response ||
            response.status !== 'eating' ||
            response.checkedIn
        ) return

        await mutate(async () => {
            const today = getToday()

            const { data: phase, error: phaseError } =
                await supabase
                    .from('meal_phases')
                    .select('phase')
                    .eq('meal_id', mealId)
                    .eq('meal_date', today)
                    .maybeSingle()

            if (phaseError) throw phaseError

            if (phase?.phase === 'closed') {
                throw new Error('Meal service is closed')
            }

            const { data, error } = await supabase
                .from('meal_responses')
                .update({
                    checked_in: true,
                    updated_at: new Date().toISOString(),
                })
                .eq('student_id', userId)
                .eq('meal_id', mealId)
                .eq('meal_date', today)
                .eq('status', 'eating')
                .eq('checked_in', false)
                .select('id')

            if (error) throw error

            if (!data?.length) {
                throw new Error('No eligible meal response found')
            }
        })
    }

    // Administrator: reset today's demo records

    async function resetResponses() {
        if (role !== 'admin' || !studentId) return

        const confirmed = window.confirm(
            "Reset today's demo meal responses and service controls?"
        )

        if (!confirmed) return

        await mutate(async () => {
            const today = getToday()

            const { error: responseError } = await supabase
                .from('meal_responses')
                .delete()
                .eq('student_id', studentId)
                .eq('meal_date', today)

            if (responseError) throw responseError

            const { error: phaseError } = await supabase
                .from('meal_phases')
                .delete()
                .eq('meal_date', today)

            if (phaseError) throw phaseError

            localStorage.removeItem('mealcheck-feedback')
        })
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
            {userId && syncError && (
                <div
                    role="alert"
                    className="bg-red-50 text-red-700 p-3 text-sm text-center"
                >
                    {syncError}
                </div>
            )}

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
