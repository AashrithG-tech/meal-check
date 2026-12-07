import { useEffect, useRef, useState } from 'react'

import {
    CalendarClock,
    Settings2,
    Clock,
    Lock,
    Unlock,
    AlertCircle,
    CheckCircle2,
    Loader2,
    Save,
    RefreshCw,
} from 'lucide-react'

import { supabase } from '../lib/supabase'
import type { MealPhase } from '../types'

interface Props {
    hostelId: string
    onUpdated: () => void
}

interface RecurringSchedule {
    meal_id: string
    declaration_cutoff: string
    service_start: string
    service_end: string
    is_enabled: boolean
}

interface DailySession {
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

interface ScheduleDraft {
    declaration_cutoff: string
    service_start: string
    service_end: string
}

const mealOptions = [
    { id: 'breakfast', label: 'Breakfast' },
    { id: 'lunch', label: 'Lunch' },
    { id: 'dinner', label: 'Dinner' },
]

const scheduleFields: {
    field: keyof ScheduleDraft
    label: string
}[] = [
    {
        field: 'declaration_cutoff',
        label: 'Declaration cutoff',
    },
    {
        field: 'service_start',
        label: 'Service starts',
    },
    {
        field: 'service_end',
        label: 'Service ends',
    },
]

function normalizeTime(value: string): string {
    return value.slice(0, 5)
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

    const period = hour >= 12 ? 'PM' : 'AM'

    return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${period}`
}

function phaseStyle(phase: MealPhase): string {

    switch (phase) {

        case 'open':
            return 'bg-green-50 text-green-700'

        case 'locked':
            return 'bg-amber-50 text-amber-700'

        default:
            return 'bg-gray-100 text-gray-600'

    }
}

export default function HostelMealManagement({
                                                 hostelId,
                                                 onUpdated,
                                             }: Props) {

    const [schedules, setSchedules] =
        useState<RecurringSchedule[]>([])

    const [sessions, setSessions] =
        useState<DailySession[]>([])

    const [drafts, setDrafts] =
        useState<Record<string, ScheduleDraft>>({})

    const [loading, setLoading] = useState(true)

    const [refreshKey, setRefreshKey] =
        useState(0)

    const [saving, setSaving] =
        useState<string | null>(null)

    const [loadedHostel, setLoadedHostel] =
        useState('')

    const [loadError, setLoadError] = useState('')
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const busy = useRef(false)
    const requestVersion = useRef(0)

    const ready =
        !loading &&
        !loadError &&
        loadedHostel === hostelId

    // Load recurring schedules and daily sessions.

    useEffect(() => {

        let active = true
        let fetching = false

        requestVersion.current++

        setLoading(true)
        setLoadedHostel('')
        setLoadError('')
        setError('')
        setSuccess('')
        setSchedules([])
        setSessions([])
        setDrafts({})

        async function loadSettings() {

            try {

                const [
                    scheduleResult,
                    sessionResult,
                ] = await Promise.all([

                    supabase
                        .from('hostel_meal_schedules')
                        .select(
                            'meal_id, declaration_cutoff, service_start, service_end, is_enabled'
                        )
                        .eq('hostel_id', hostelId),

                    supabase.rpc(
                        'get_hostel_meal_state',
                        {
                            p_hostel_id: hostelId,
                        }
                    ),

                ])

                if (scheduleResult.error) {
                    throw scheduleResult.error
                }

                if (sessionResult.error) {
                    throw sessionResult.error
                }

                if (!active) return

                const rows = (scheduleResult.data ?? []) as RecurringSchedule[]

                const dailyRows = (sessionResult.data ?? []) as DailySession[]

                const nextDrafts:
                    Record<string, ScheduleDraft> = {}

                for (const row of rows) {

                    nextDrafts[row.meal_id] = {

                        declaration_cutoff:
                            normalizeTime(
                                row.declaration_cutoff
                            ),

                        service_start:
                            normalizeTime(
                                row.service_start
                            ),

                        service_end:
                            normalizeTime(
                                row.service_end
                            ),

                    }

                }

                setSchedules(rows)
                setSessions(dailyRows)
                setDrafts(nextDrafts)
                setLoadedHostel(hostelId)

            } catch (error) {

                console.error(
                    'Meal management loading error:',
                    error
                )

                if (active) {

                    setLoadError(
                        'Unable to load hostel meal settings.'
                    )

                }

            } finally {

                if (active) {
                    setLoading(false)
                }

            }
        }

        // Refresh session states without overwriting drafts.

        async function refreshSessions() {

            if (
                !active ||
                fetching ||
                busy.current ||
                document.visibilityState !== 'visible'
            ) return

            fetching = true

            const currentVersion =
                requestVersion.current

            try {

                const { data, error } =
                    await supabase.rpc(
                        'get_hostel_meal_state',
                        {
                            p_hostel_id: hostelId,
                        }
                    )

                if (error) throw error

                if (
                    active &&
                    !busy.current &&
                    currentVersion === requestVersion.current
                ) {

                    setSessions(
                        (data ?? []) as DailySession[]
                    )

                }

            } catch (error) {

                console.error(
                    'Session refresh error:',
                    error
                )

                if (
                    active &&
                    currentVersion === requestVersion.current
                ) {

                    setSessions([])

                }

            } finally {

                fetching = false

            }
        }

        void loadSettings()

        const interval = window.setInterval(
            () => void refreshSessions(),
            15000
        )

        function handleVisibilityChange() {

            if (
                document.visibilityState === 'visible'
            ) {

                void refreshSessions()

            }
        }

        document.addEventListener(
            'visibilitychange',
            handleVisibilityChange
        )

        return () => {

            active = false

            requestVersion.current++

            window.clearInterval(interval)

            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange
            )

        }

    }, [hostelId, refreshKey])

    // Update an individual schedule field.

    function updateDraft(
        mealId: string,
        field: keyof ScheduleDraft,
        value: string
    ) {

        setDrafts(previous => ({

            ...previous,

            [mealId]: {

                ...previous[mealId],

                [field]: value,

            },

        }))

        setError('')
        setSuccess('')
    }

    // Detect unsaved schedule changes.

    function hasChanges(mealId: string): boolean {

        const original = schedules.find(
            row => row.meal_id === mealId
        )

        const draft = drafts[mealId]

        if (!original || !draft) return false

        return (

            draft.declaration_cutoff !==
            normalizeTime(
                original.declaration_cutoff
            ) ||

            draft.service_start !==
            normalizeTime(
                original.service_start
            ) ||

            draft.service_end !==
            normalizeTime(
                original.service_end
            )

        )
    }

    // Save recurring schedule changes.

    async function saveSchedule(mealId: string) {

        if (
            busy.current ||
            !ready ||
            !hasChanges(mealId)
        ) return

        const draft = drafts[mealId]

        if (!draft) return

        const {
            declaration_cutoff,
            service_start,
            service_end,
        } = draft

        if (
            !declaration_cutoff ||
            !service_start ||
            !service_end ||
            declaration_cutoff >= service_start ||
            service_start >= service_end
        ) {

            setError(
                'Declaration cutoff must be before service start, and service start must be before service end.'
            )

            return
        }

        const confirmed = window.confirm(
            'Save these timings for future meal sessions? Existing daily sessions will retain their original timings.'
        )

        if (!confirmed) return

        busy.current = true
        requestVersion.current++

        setSaving(`schedule-${mealId}`)
        setError('')
        setSuccess('')

        try {

            const { error } = await supabase.rpc(
                'update_hostel_meal_schedule',
                {

                    p_hostel_id: hostelId,

                    p_meal_id: mealId,

                    p_declaration_cutoff:
                    declaration_cutoff,

                    p_service_start:
                    service_start,

                    p_service_end:
                    service_end,

                }
            )

            if (error) throw error

            setSchedules(previous =>
                previous.map(row =>
                    row.meal_id === mealId
                        ? {
                            ...row,
                            ...draft,
                        }
                        : row
                )
            )

            const mealLabel =
                mealOptions.find(
                    meal => meal.id === mealId
                )?.label ?? 'Meal'

            setSuccess(
                `${mealLabel} schedule updated successfully for future sessions.`
            )

            onUpdated()

        } catch (error) {

            console.error(
                'Schedule update error:',
                error
            )

            setError(
                'Unable to save meal timings. Please verify your settings and try again.'
            )

        } finally {

            busy.current = false
            setSaving(null)

        }
    }

    // Change today's meal service phase.

    async function changePhase(
        session: DailySession,
        phase: MealPhase
    ) {

        if (
            busy.current ||
            !ready ||
            session.hostel_id !== hostelId ||
            !sessions.some(
                row =>
                    row.session_id === session.session_id
            )
        ) return

        if (session.phase === 'closed') {

            setError(
                'Closed meal sessions cannot be changed through this interface.'
            )

            return
        }

        const messages: Record<MealPhase, string> = {

            open:
                'Allow declarations again? The original declaration deadline still applies.',

            locked:
                'Lock meal declarations? Attendance will remain governed by the scheduled service hours.',

            closed:
                'Close this meal service? Students will no longer be able to declare meals or check in.',

        }

        if (!window.confirm(messages[phase])) {
            return
        }

        busy.current = true
        requestVersion.current++

        setSaving(`phase-${session.meal_id}`)
        setError('')
        setSuccess('')

        try {

            const { error: updateError } =
                await supabase.rpc(
                    'set_hostel_meal_phase',
                    {

                        p_session_id:
                        session.session_id,

                        p_phase: phase,

                    }
                )

            if (updateError) throw updateError

            onUpdated()

            const {
                data,
                error: refreshError,
            } = await supabase.rpc(
                'get_hostel_meal_state',
                {
                    p_hostel_id: hostelId,
                }
            )

            if (refreshError) {

                setSessions([])

                setSuccess(
                    'Service control saved.'
                )

                setError(
                    'Unable to refresh the latest service state. Please reload the settings.'
                )

                return
            }

            const rows = (data ?? []) as DailySession[]

            setSessions(rows)

            const effectivePhase = rows.find(
                row =>
                    row.session_id === session.session_id
            )?.phase

            setSuccess(
                `Service control saved. Effective phase: ${effectivePhase ?? 'unavailable'}.`
            )

        } catch (error) {

            console.error(
                'Service control error:',
                error
            )

            setError(
                'Unable to update meal service. Please try again.'
            )

        } finally {

            busy.current = false
            setSaving(null)

        }
    }

    // Reload all settings.

    function reloadSettings() {

        if (busy.current) return

        const unsaved = Object.keys(drafts).some(
            mealId => hasChanges(mealId)
        )

        if (
            unsaved &&
            !window.confirm(
                'Reloading will discard unsaved schedule changes. Continue?'
            )
        ) return

        setRefreshKey(previous => previous + 1)

    }

    return (

        <section className="space-y-5">

            {/* Section header */}

            <div className="flex items-center justify-between gap-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary p-3 rounded-xl">

                        <Settings2 size={24} />

                    </div>

                    <div>

                        <h2 className="text-xl font-bold">
                            Meal Management
                        </h2>

                        <p className="text-sm text-gray-500 mt-1">
                            Manage schedules and service windows.
                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    disabled={loading || saving !== null}
                    onClick={reloadSettings}
                    aria-label="Reload meal settings"
                    className="bg-white border border-gray-200 p-3 rounded-xl text-primary disabled:opacity-50"
                >

                    <RefreshCw
                        size={19}
                        className={
                            loading ? 'animate-spin' : ''
                        }
                    />

                </button>

            </div>

            {/* Error message */}

            {error && (

                <div
                    role="alert"
                    className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex gap-3"
                >

                    <AlertCircle
                        size={20}
                        className="shrink-0"
                    />

                    <p className="text-sm">
                        {error}
                    </p>

                </div>

            )}

            {/* Success message */}

            {success && (

                <div
                    role="status"
                    className="bg-green-50 border border-green-200 text-green-700 rounded-xl p-4 flex gap-3"
                >

                    <CheckCircle2
                        size={20}
                        className="shrink-0"
                    />

                    <p className="text-sm">
                        {success}
                    </p>

                </div>

            )}

            {loading ? (

                <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">

                    <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto" />

                    <p className="text-sm text-gray-500 mt-3">
                        Loading meal settings...
                    </p>

                </div>

            ) : loadError ? (

                <div className="bg-red-50 rounded-xl p-5">

                    <p className="text-sm text-red-600">
                        {loadError}
                    </p>

                    <button
                        onClick={reloadSettings}
                        className="text-sm font-semibold text-red-700 mt-3"
                    >
                        Try Again
                    </button>

                </div>

            ) : (

                <>

                    {/* Recurring schedules */}

                    <div className="bg-white border border-gray-200 rounded-2xl p-5">

                        <div className="flex items-center gap-3">

                            <CalendarClock
                                size={24}
                                className="text-primary"
                            />

                            <h3 className="text-lg font-bold">
                                Recurring Meal Schedule
                            </h3>

                        </div>

                        <p className="text-sm text-gray-500 mt-3">
                            Configure daily meal timings for
                            the selected hostel.
                        </p>

                        <div className="bg-blue-50 text-blue-700 rounded-xl p-4 text-sm mt-4">

                            Changes apply to future sessions.
                            Today's existing sessions and
                            historical records remain unchanged.

                        </div>

                        <div className="grid lg:grid-cols-3 gap-4 mt-6">

                            {mealOptions.map(meal => {

                                const draft = drafts[meal.id]

                                const original =
                                    schedules.find(
                                        row =>
                                            row.meal_id === meal.id
                                    )

                                const changed =
                                    hasChanges(meal.id)

                                return (

                                    <div
                                        key={meal.id}
                                        className="border border-gray-200 rounded-2xl p-4"
                                    >

                                        <div className="flex items-center justify-between gap-3">

                                            <h4 className="font-bold">
                                                {meal.label}
                                            </h4>

                                            {changed && (

                                                <span className="text-xs text-amber-600 font-medium">
                                                    Unsaved
                                                </span>

                                            )}

                                        </div>

                                        {!draft ? (

                                            <p className="text-sm text-gray-500 mt-4">
                                                No recurring schedule configured.
                                            </p>

                                        ) : (

                                            <>

                                                {!original?.is_enabled && (

                                                    <p className="text-xs text-amber-600 mt-3">
                                                        This schedule is disabled.
                                                    </p>

                                                )}

                                                <div className="space-y-4 mt-5">

                                                    {scheduleFields.map(item => (

                                                        <label
                                                            key={item.field}
                                                            className="block"
                                                        >

                                                            <span className="text-xs font-medium text-gray-600">
                                                                {item.label}
                                                            </span>

                                                            <input
                                                                type="time"
                                                                value={
                                                                    draft[item.field]
                                                                }
                                                                disabled={
                                                                    saving !== null
                                                                }
                                                                onChange={event =>
                                                                    updateDraft(
                                                                        meal.id,
                                                                        item.field,
                                                                        event.target.value
                                                                    )
                                                                }
                                                                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 mt-2"
                                                            />

                                                        </label>

                                                    ))}

                                                </div>

                                                <button
                                                    type="button"
                                                    disabled={
                                                        !ready ||
                                                        !changed ||
                                                        saving !== null
                                                    }
                                                    onClick={() =>
                                                        void saveSchedule(
                                                            meal.id
                                                        )
                                                    }
                                                    className="w-full bg-primary text-white rounded-xl py-3 mt-5 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                                                >

                                                    {saving === `schedule-${meal.id}` ? (

                                                        <Loader2
                                                            size={17}
                                                            className="animate-spin"
                                                        />

                                                    ) : (

                                                        <Save size={17} />

                                                    )}

                                                    {saving === `schedule-${meal.id}`
                                                        ? 'Saving...'
                                                        : 'Save Schedule'}

                                                </button>

                                            </>

                                        )}

                                    </div>

                                )

                            })}

                        </div>

                    </div>

                    {/* Today's service controls */}

                    <div className="bg-white border border-gray-200 rounded-2xl p-5">

                        <h3 className="text-lg font-bold">
                            Today's Meal Service Controls
                        </h3>

                        <p className="text-sm text-gray-500 mt-2">

                            Manage today's existing sessions
                            without changing their scheduled timings.

                        </p>

                        <div className="grid lg:grid-cols-3 gap-4 mt-6">

                            {mealOptions.map(meal => {

                                const session = sessions.find(
                                    row =>
                                        row.meal_id === meal.id
                                )

                                return (

                                    <div
                                        key={meal.id}
                                        className="border border-gray-200 rounded-2xl p-4"
                                    >

                                        <div className="flex items-center justify-between gap-2">

                                            <h4 className="font-bold">
                                                {meal.label}
                                            </h4>

                                            {session && (

                                                <span className={`text-xs capitalize font-semibold px-3 py-1 rounded-full ${phaseStyle(session.phase)}`}>

                                                    {session.phase}

                                                </span>

                                            )}

                                        </div>

                                        {!session ? (

                                            <p className="text-sm text-gray-500 mt-4">
                                                No session available.
                                            </p>

                                        ) : (

                                            <>

                                                <p className="text-xs text-gray-500 mt-3">
                                                    {session.meal_date}
                                                </p>

                                                <div className="bg-gray-50 rounded-xl p-3 mt-4 space-y-2 text-xs text-gray-600">

                                                    <p>

                                                        Cutoff: {
                                                        formatTime(
                                                            session.declaration_cutoff
                                                        )
                                                    }

                                                    </p>

                                                    <p>

                                                        Service: {
                                                        formatTime(
                                                            session.service_start
                                                        )
                                                    }

                                                        {' – '}

                                                        {
                                                            formatTime(
                                                                session.service_end
                                                            )
                                                        }

                                                    </p>

                                                    <p className={
                                                        session.attendance_open
                                                            ? 'text-green-600 font-medium'
                                                            : 'text-gray-500'
                                                    }>

                                                        Attendance: {
                                                        session.attendance_open
                                                            ? 'Open'
                                                            : 'Unavailable'
                                                    }

                                                    </p>

                                                </div>

                                                <div className="space-y-2 mt-5">

                                                    <button
                                                        type="button"
                                                        disabled={
                                                            !ready ||
                                                            saving !== null ||
                                                            session.phase !== 'locked'
                                                        }
                                                        onClick={() =>
                                                            void changePhase(
                                                                session,
                                                                'open'
                                                            )
                                                        }
                                                        className="w-full flex items-center justify-center gap-2 bg-green-50 text-green-700 rounded-xl py-3 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                                                    >

                                                        <Unlock size={17} />

                                                        Allow Declarations

                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={
                                                            !ready ||
                                                            saving !== null ||
                                                            session.phase !== 'open'
                                                        }
                                                        onClick={() =>
                                                            void changePhase(
                                                                session,
                                                                'locked'
                                                            )
                                                        }
                                                        className="w-full flex items-center justify-center gap-2 bg-amber-50 text-amber-700 rounded-xl py-3 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                                                    >

                                                        <Lock size={17} />

                                                        Lock Declarations

                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={
                                                            !ready ||
                                                            saving !== null ||
                                                            session.phase === 'closed'
                                                        }
                                                        onClick={() =>
                                                            void changePhase(
                                                                session,
                                                                'closed'
                                                            )
                                                        }
                                                        className="w-full flex items-center justify-center gap-2 bg-red-50 text-red-600 rounded-xl py-3 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                                                    >

                                                        <Clock size={17} />

                                                        Close Service

                                                    </button>

                                                </div>

                                                {saving === `phase-${meal.id}` && (

                                                    <div className="flex items-center justify-center gap-2 text-xs text-gray-500 mt-4">

                                                        <Loader2
                                                            size={15}
                                                            className="animate-spin"
                                                        />

                                                        Updating service...

                                                    </div>

                                                )}

                                                {session.phase === 'closed' && (

                                                    <p className="text-xs text-gray-500 mt-4">
                                                        This meal service is closed.
                                                    </p>

                                                )}

                                            </>

                                        )}

                                    </div>

                                )

                            })}

                        </div>

                        <p className="text-xs text-gray-500 mt-5 leading-relaxed">

                            Manual controls cannot extend the
                            original declaration deadline or
                            scheduled attendance window.

                        </p>

                    </div>

                </>

            )}

        </section>

    )
}