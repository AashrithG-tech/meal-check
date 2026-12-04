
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

export interface MealScheduleRow {
    meal_id: string
    meal_date: string
    phase: MealPhase
    attendance_open: boolean
    declaration_cutoff: string
    service_start: string
    service_end: string
    server_time: string
}

interface MealContextType {
    responses: MealResponse[]
    phases: Record<string, MealPhase>
    attendanceWindows: Record<string, boolean>
    schedules: Record<string, MealScheduleRow>
    ready: boolean

    setMealStatus: (
        mealId: string,
        status: MealStatus
    ) => void

    getMealStatus: (mealId: string) => MealStatus

    getMealPhase: (mealId: string) => MealPhase

    isAttendanceOpen: (mealId: string) => boolean

    setMealPhase: (
        mealId: string,
        phase: MealPhase
    ) => void

    checkIn: (mealId: string) => Promise<boolean>

    resetResponses: () => void
}

const MealContext = createContext<MealContextType | undefined>(
    undefined
)

// Default student meal responses

function initialResponses(): MealResponse[] {
    return meals.map(meal => ({
        mealId: meal.id,
        status: 'pending',
        checkedIn: false,
    }))
}

// Fail-safe default phases

function initialPhases(): Record<string, MealPhase> {
    return Object.fromEntries(
        meals.map(meal => [meal.id, 'closed'])
    )
}

// Default attendance availability

function initialAttendanceWindows(): Record<string, boolean> {
    return Object.fromEntries(
        meals.map(meal => [meal.id, false])
    )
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

    const [attendanceWindows, setAttendanceWindows] =
        useState<Record<string, boolean>>(
            initialAttendanceWindows
        )

    const [schedules, setSchedules] =
        useState<Record<string, MealScheduleRow>>({})

    const [studentId, setStudentId] =
        useState<string | null>(null)

    const [ready, setReady] = useState(false)

    const [syncError, setSyncError] = useState('')

    const busy = useRef(false)
    const version = useRef(0)

    const refreshRef = useRef<() => Promise<void>>(
        async () => {}
    )

    // Synchronize database records

    useEffect(() => {
        let active = true
        let fetching = false
        let targetId: string | null = null

        version.current++

        setReady(false)
        setStudentId(null)
        setResponses(initialResponses())
        setPhases(initialPhases())
        setAttendanceWindows(initialAttendanceWindows())
        setSchedules({})
        setSyncError('')

        if (!userId || !role) return

        async function refresh() {
            if (!active || fetching || busy.current) {
                return
            }

            fetching = true

            const currentVersion = version.current

            try {
                // Identify the target student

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

                // Fetch server-controlled meal schedules

                const phaseResult = await supabase.rpc(
                    'get_meal_schedule_state'
                )

                if (phaseResult.error) {
                    throw phaseResult.error
                }

                const scheduleRows =
                    (phaseResult.data ?? []) as MealScheduleRow[]

                // Validate schedule completeness

                if (
                    scheduleRows.length !== meals.length ||
                    !meals.every(meal =>
                        scheduleRows.some(
                            row => row.meal_id === meal.id
                        )
                    )
                ) {
                    throw new Error(
                        'Incomplete meal schedule'
                    )
                }

                // Use server-generated Indian date

                const today = scheduleRows[0].meal_date

                if (
                    !today ||
                    scheduleRows.some(
                        row => row.meal_date !== today
                    )
                ) {
                    throw new Error(
                        'Invalid meal schedule date'
                    )
                }

                // Fetch today's student responses

                const responseResult = await supabase
                    .from('meal_responses')
                    .select('meal_id, status, checked_in')
                    .eq('student_id', targetId)
                    .eq('meal_date', today)

                if (responseResult.error) {
                    throw responseResult.error
                }

                // Ignore outdated requests

                if (
                    !active ||
                    currentVersion !== version.current
                ) {
                    return
                }

                // Process student responses

                const nextResponses = initialResponses()

                for (const row of responseResult.data ?? []) {
                    const response = nextResponses.find(
                        item => item.mealId === row.meal_id
                    )

                    if (response) {
                        response.status =
                            row.status as MealStatus

                        response.checkedIn =
                            row.checked_in
                    }
                }

                // Process schedules and availability

                const nextPhases = initialPhases()

                const nextAttendance =
                    initialAttendanceWindows()

                const nextSchedules:
                    Record<string, MealScheduleRow> = {}

                for (const row of scheduleRows) {
                    nextPhases[row.meal_id] = row.phase

                    nextAttendance[row.meal_id] =
                        row.attendance_open === true

                    nextSchedules[row.meal_id] = row
                }

                // Update application state

                setStudentId(targetId)
                setResponses(nextResponses)
                setPhases(nextPhases)
                setAttendanceWindows(nextAttendance)
                setSchedules(nextSchedules)

                setReady(true)
                setSyncError('')

            } catch (error) {
                console.error(
                    'Meal synchronization error:',
                    error
                )

                if (
                    active &&
                    currentVersion === version.current
                ) {
                    setReady(false)

                    setPhases(initialPhases())

                    setAttendanceWindows(
                        initialAttendanceWindows()
                    )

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

        // Synchronize every three seconds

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

    // Safely execute database mutations

    async function mutate(
        operation: () => Promise<void>
    ): Promise<boolean> {
        if (busy.current) return false

        if (!ready) {
            alert(
                'Meal data is still loading. Please try again.'
            )

            return false
        }

        busy.current = true

        version.current++

        try {
            await operation()

            return true

        } catch (error) {
            console.error('Meal update error:', error)

            alert(
                'Unable to update meal data. Please try again.'
            )

            return false

        } finally {
            busy.current = false

            await refreshRef.current()
        }
    }

    // Get effective server-controlled phase

    function getMealPhase(mealId: string): MealPhase {
        if (!ready) return 'closed'

        return phases[mealId] ?? 'closed'
    }

    // Get current declaration

    function getMealStatus(mealId: string): MealStatus {
        return responses.find(
            response => response.mealId === mealId
        )?.status ?? 'pending'
    }

    // Check attendance availability

    function isAttendanceOpen(mealId: string): boolean {
        return (
            ready &&
            attendanceWindows[mealId] === true
        )
    }

    // Student: declare eating or skipping

    async function setMealStatus(
        mealId: string,
        status: MealStatus
    ) {
        if (role !== 'student' || !userId) return

        const meal = meals.find(
            m => m.id === mealId
        )

        if (!meal || meal.locked) return

        if (getMealPhase(mealId) !== 'open') return

        const response = responses.find(
            r => r.mealId === mealId
        )

        if (response?.checkedIn) return

        await mutate(async () => {
            const { error } = await supabase.rpc(
                'declare_meal',
                {
                    p_meal_id: mealId,
                    p_status: status,
                }
            )

            if (error) throw error
        })
    }

    // Administrator: control meal phases

    async function setMealPhase(
        mealId: string,
        phase: MealPhase
    ) {
        if (role !== 'admin' || !userId) return

        if (!meals.some(meal => meal.id === mealId)) {
            return
        }

        await mutate(async () => {
            const { error } = await supabase.rpc(
                'set_meal_phase',
                {
                    p_meal_id: mealId,
                    p_phase: phase,
                }
            )

            if (error) throw error
        })
    }

    // Student: mark attendance

    async function checkIn(
        mealId: string
    ): Promise<boolean> {
        if (role !== 'student' || !userId) {
            return false
        }

        if (!isAttendanceOpen(mealId)) {
            return false
        }

        const response = responses.find(
            r => r.mealId === mealId
        )

        if (
            !response ||
            response.status !== 'eating' ||
            response.checkedIn
        ) {
            return false
        }

        return mutate(async () => {
            const { error } = await supabase.rpc(
                'check_in_meal',
                {
                    p_meal_id: mealId,
                }
            )

            if (error) throw error
        })
    }

    // Administrator: reset today's demo records

    async function resetResponses() {
        if (role !== 'admin' || !studentId) return

        const confirmed = window.confirm(
            "Reset today's demo meal responses, attendance, feedback and service controls? This cannot be undone."
        )

        if (!confirmed) return

        await mutate(async () => {
            const { error } = await supabase.rpc(
                'reset_demo_meals'
            )

            if (error) throw error
        })
    }

    return (
        <MealContext.Provider
            value={{
                responses,
                phases,
                attendanceWindows,
                schedules,
                ready,
                setMealStatus,
                getMealStatus,
                getMealPhase,
                isAttendanceOpen,
                setMealPhase,
                checkIn,
                resetResponses,
            }}
        >
            {userId && syncError && (
                <div
                    role="alert"
                    className="bg-red-50 text-red-700
                    p-3 text-sm text-center"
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
