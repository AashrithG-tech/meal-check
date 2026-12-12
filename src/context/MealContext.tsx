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
    session_id: string
    hostel_id: string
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

function initialPhases(): Record<string, MealPhase> {
    return Object.fromEntries(
        meals.map(meal => [meal.id, 'closed'])
    )
}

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
        useState<MealResponse[]>([])

    const [phases, setPhases] =
        useState<Record<string, MealPhase>>(initialPhases)

    const [attendanceWindows, setAttendanceWindows] =
        useState<Record<string, boolean>>(
            initialAttendanceWindows
        )

    const [schedules, setSchedules] =
        useState<Record<string, MealScheduleRow>>({})

    const [ready, setReady] = useState(false)

    const [syncError, setSyncError] = useState('')

    const [loadedIdentity, setLoadedIdentity] =
        useState<string | null>(null)

    const busy = useRef(false)
    const version = useRef(0)

    const refreshRef = useRef<() => Promise<void>>(
        async () => {}
    )

    const identity =
        userId && role
            ? `${userId}:${role}`
            : null

    const dataReady =
        ready &&
        identity !== null &&
        loadedIdentity === identity

    // Synchronize the authenticated user's hostel data.

    useEffect(() => {

        let active = true
        let fetching = false

        version.current++

        setReady(false)
        setLoadedIdentity(null)
        setResponses([])
        setPhases(initialPhases())
        setAttendanceWindows(initialAttendanceWindows())
        setSchedules({})
        setSyncError('')

        if (!userId || !role || !identity) {
            return
        }

        async function refresh() {

            if (
                !active ||
                fetching ||
                busy.current
            ) {
                return
            }

            fetching = true

            const currentVersion = version.current

            try {

                // 1. Resolve the user's authorized hostel.

                const {
                    data: hostelId,
                    error: hostelError,
                } = await supabase.rpc(
                    'current_hostel_id'
                )

                if (hostelError) {
                    throw hostelError
                }

                if (!hostelId) {
                    throw new Error(
                        'No active hostel assigned to this account'
                    )
                }

                // 2. Load today's hostel meal sessions.

                const {
                    data: scheduleData,
                    error: scheduleError,
                } = await supabase.rpc(
                    'get_hostel_meal_state',
                    {
                        p_hostel_id: hostelId,
                    }
                )

                if (scheduleError) {
                    throw scheduleError
                }

                const scheduleRows =
                    (scheduleData ?? []) as MealScheduleRow[]

                // Validate the returned schedule.

                const sessionIds = scheduleRows.map(
                    row => row.session_id
                )

                const mealIds = scheduleRows.map(
                    row => row.meal_id
                )

                if (
                    new Set(sessionIds).size !== sessionIds.length ||
                    new Set(mealIds).size !== mealIds.length ||
                    scheduleRows.some(row =>
                        !row.session_id ||
                        row.hostel_id !== hostelId ||
                        !row.meal_date ||
                        !meals.some(
                            meal => meal.id === row.meal_id
                        )
                    )
                ) {
                    throw new Error(
                        'Invalid hostel meal schedule'
                    )
                }

                const today = scheduleRows[0]?.meal_date

                if (
                    scheduleRows.some(
                        row => row.meal_date !== today
                    )
                ) {
                    throw new Error(
                        'Inconsistent meal schedule date'
                    )
                }

                // 3. Initialize server-controlled availability.

                const nextPhases = initialPhases()

                const nextAttendance =
                    initialAttendanceWindows()

                const nextSchedules:
                    Record<string, MealScheduleRow> = {}

                const nextResponses: MealResponse[] = []

                let eligibleSessionIds = new Set(
                    sessionIds
                )

                const verifiedSessionIds = new Set<string>()


                // 4. Check student eligibility using
                // historical roster snapshots.

                if (
                    role === 'student' &&
                    sessionIds.length > 0
                ) {

                    const {
                        data: sessionRecords,
                        error: sessionError,
                    } = await supabase
                        .from('hostel_meal_sessions')
                        .select('id, roster_captured_at, roster_status')
                        .in('id', sessionIds)

                    if (sessionError) {
                        throw sessionError
                    }

                    if (
                        !sessionRecords ||
                        sessionRecords.length !== sessionIds.length
                    ) {
                        throw new Error(
                            'Unable to verify meal session eligibility'
                        )
                    }

                    const {
                        data: rosterRecords,
                        error: rosterError,
                    } = await supabase
                        .from('hostel_meal_session_students')
                        .select('session_id')
                        .eq('student_id', userId!)
                        .in('session_id', sessionIds)

                    if (rosterError) {
                        throw rosterError
                    }

                    const rosterSessionIds = new Set(
                        (rosterRecords ?? []).map(
                            row => row.session_id
                        )
                    )

                    for (const session of sessionRecords) {

                        if (
                            session.roster_status === 'captured' &&
                            session.roster_captured_at !== null
                        ) {
                            verifiedSessionIds.add(session.id)
                        }

                    }

                    eligibleSessionIds = new Set(
                        sessionRecords
                            .filter(row =>
                                (
                                    row.roster_status === 'captured' &&
                                    row.roster_captured_at !== null &&
                                    rosterSessionIds.has(row.id)
                                ) ||
                                (
                                    row.roster_status === 'legacy_unknown' &&
                                    rosterSessionIds.has(row.id)
                                )
                            )
                            .map(row => row.id)
                    )
                }

                // 5. Map database sessions to UI meal cards.

                for (const row of scheduleRows) {

                    const eligible =
                        role === 'admin' ||
                        eligibleSessionIds.has(row.session_id)

                    nextPhases[row.meal_id] =
                        eligible &&
                        (
                            role === 'admin' ||
                            verifiedSessionIds.has(row.session_id)
                        )
                            ? row.phase
                            : 'closed'

                    nextAttendance[row.meal_id] =
                        eligible &&
                        (
                            role === 'admin' ||
                            verifiedSessionIds.has(row.session_id)
                        ) &&
                        row.attendance_open === true

                    nextSchedules[row.meal_id] = {
                        ...row,
                        phase: nextPhases[row.meal_id],
                        attendance_open:
                            nextAttendance[row.meal_id],
                    }

                    if (
                        role === 'student' &&
                        eligible
                    ) {
                        nextResponses.push({
                            mealId: row.meal_id,
                            status: 'pending',
                            checkedIn: false,
                        })
                    }
                }

                // 6. Load only the authenticated student's
                // own meal declarations.

                if (
                    role === 'student' &&
                    sessionIds.length > 0
                ) {

                    const {
                        data: responseData,
                        error: responseError,
                    } = await supabase
                        .from('hostel_meal_responses')
                        .select(
                            'session_id, status, checked_in'
                        )
                        .eq('student_id', userId!)
                        .in('session_id', sessionIds)

                    if (responseError) {
                        throw responseError
                    }

                    const sessionMap = new Map(
                        scheduleRows.map(row => [
                            row.session_id,
                            row.meal_id,
                        ])
                    )

                    for (const row of responseData ?? []) {

                        const mealId = sessionMap.get(
                            row.session_id
                        )

                        const response = nextResponses.find(
                            item => item.mealId === mealId
                        )

                        if (response) {

                            response.status =
                                row.status as MealStatus

                            response.checkedIn =
                                row.checked_in === true
                        }
                    }
                }

                // 7. Ignore stale requests after account changes.

                if (
                    !active ||
                    currentVersion !== version.current
                ) {
                    return
                }

                setResponses(nextResponses)
                setPhases(nextPhases)
                setAttendanceWindows(nextAttendance)
                setSchedules(nextSchedules)

                setLoadedIdentity(identity)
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
                    setResponses([])
                    setSchedules({})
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

        // Poll the server for changes to schedules
        // and meal declarations.

        const interval = window.setInterval(() => {

            if (
                document.visibilityState === 'visible'
            ) {
                void refresh()
            }

        }, 20000)

        function handleVisibilityChange() {

            if (
                document.visibilityState === 'visible'
            ) {
                void refresh()
            }
        }

        document.addEventListener(
            'visibilitychange',
            handleVisibilityChange
        )

        return () => {

            active = false

            version.current++

            window.clearInterval(interval)

            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange
            )

            refreshRef.current = async () => {}

        }

    }, [userId, role, identity])

    // Execute meal updates safely.

    async function mutate(
        operation: () => Promise<void>
    ): Promise<boolean> {

        if (busy.current) return false

        if (!dataReady) {

            alert(
                'Meal data is still loading. Please try again.'
            )

            return false
        }

        busy.current = true
        version.current++

        const mutationVersion = version.current

        try {

            await operation()

            return mutationVersion === version.current

        } catch (error) {

            console.error(
                'Meal update error:',
                error
            )

            if (
                mutationVersion === version.current
            ) {

                alert(
                    'Unable to update meal data. The meal may no longer be available for this action.'
                )
            }

            return false

        } finally {

            busy.current = false

            await refreshRef.current()

        }
    }

    // Retrieve the effective meal phase.

    function getMealPhase(
        mealId: string
    ): MealPhase {

        if (!dataReady) return 'closed'

        return phases[mealId] ?? 'closed'
    }

    // Retrieve the student's declaration.

    function getMealStatus(
        mealId: string
    ): MealStatus {

        if (!dataReady) return 'pending'

        return responses.find(
            response => response.mealId === mealId
        )?.status ?? 'pending'
    }

    // Check whether attendance is open.

    function isAttendanceOpen(
        mealId: string
    ): boolean {

        return (
            dataReady &&
            attendanceWindows[mealId] === true
        )
    }

    // Student: declare eating or skipping.

    async function setMealStatus(
        mealId: string,
        status: MealStatus
    ) {

        if (
            role !== 'student' ||
            !userId ||
            !dataReady
        ) return

        if (
            status !== 'eating' &&
            status !== 'skipping' &&
            status !== 'pending'
        ) return

        const schedule = schedules[mealId]

        if (!schedule) return

        if (
            getMealPhase(mealId) !== 'open'
        ) return

        const response = responses.find(
            row => row.mealId === mealId
        )

        if (
            !response ||
            response.checkedIn
        ) return

        await mutate(async () => {

            const { error } = await supabase.rpc(
                'declare_hostel_meal',
                {
                    p_session_id: schedule.session_id,
                    p_status: status,
                }
            )

            if (error) throw error

        })
    }

    // Administrator: control the selected meal session.

    async function setMealPhase(
        mealId: string,
        phase: MealPhase
    ) {

        if (
            role !== 'admin' ||
            !userId ||
            !dataReady
        ) return

        const schedule = schedules[mealId]

        if (!schedule) return

        await mutate(async () => {

            const { error } = await supabase.rpc(
                'set_hostel_meal_phase',
                {
                    p_session_id: schedule.session_id,
                    p_phase: phase,
                }
            )

            if (error) throw error

        })
    }

    // Student: record attendance.

    async function checkIn(
        _mealId: string
    ): Promise<boolean> {

        alert(
            'Attendance requires scanning the live mess QR code.'
        )

        return false

    }

    // Preserve interface compatibility while disabling
    // the destructive prototype reset operation.

    function resetResponses() {

        alert(
            'Demo reset is disabled in the new MealCheck system.'
        )
    }

    return (

        <MealContext.Provider
            value={{
                responses: dataReady ? responses : [],
                phases: dataReady ? phases : initialPhases(),
                attendanceWindows: dataReady
                    ? attendanceWindows
                    : initialAttendanceWindows(),
                schedules: dataReady ? schedules : {},
                ready: dataReady,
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