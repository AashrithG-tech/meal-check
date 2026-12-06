
import { useState, useRef } from 'react'
import {
    Settings2,
    Save,
    Loader2,
    CheckCircle2,
    AlertCircle,
} from 'lucide-react'

import { useMeals } from '../context/MealContext'
import type { MealScheduleRow } from '../context/MealContext'
import { useAuth } from '../context/AuthContext'
import { meals } from '../data/meals'
import { supabase } from '../lib/supabase'

type Times = {
    cutoff: string
    start: string
    end: string
}

function readTimes(row: MealScheduleRow): Times {
    return {
        cutoff: row.declaration_cutoff.slice(0, 5),
        start: row.service_start.slice(0, 5),
        end: row.service_end.slice(0, 5),
    }
}

function ScheduleEditor({
                            row,
                            name,
                            ready,
                        }: {
    row: MealScheduleRow
    name: string
    ready: boolean
}) {
    const [draft, setDraft] = useState<Times | null>(null)
    const [saving, setSaving] = useState(false)
    const [message, setMessage] = useState('')
    const [failed, setFailed] = useState(false)

    const busy = useRef(false)

    const times = draft ?? readTimes(row)

    const valid =
        Object.values(times).every(
            time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
        ) &&
        times.cutoff < times.start &&
        times.start < times.end

    async function save() {
        if (!valid || !ready || busy.current || !draft) {
            return
        }

        const confirmed = window.confirm(
            `Update ${name.toLowerCase()} timings? These changes will apply immediately, including today.`
        )

        if (!confirmed) return

        busy.current = true

        setSaving(true)
        setMessage('')
        setFailed(false)

        try {
            const { error } = await supabase.rpc(
                'update_meal_schedule',
                {
                    p_meal_id: row.meal_id,
                    p_declaration_cutoff: times.cutoff + ':00',
                    p_service_start: times.start + ':00',
                    p_service_end: times.end + ':00',
                }
            )

            if (error) throw error

            setMessage(
                'Schedule saved successfully. Dashboard will synchronize shortly.'
            )

        } catch (error) {
            console.error('Schedule update failed:', error)

            setFailed(true)

            setMessage(
                'Unable to save schedule. Please try again.'
            )

        } finally {
            busy.current = false
            setSaving(false)
        }
    }

    const fields: {
        key: keyof Times
        label: string
    }[] = [
        {
            key: 'cutoff',
            label: 'Declaration cutoff',
        },
        {
            key: 'start',
            label: 'Service starts',
        },
        {
            key: 'end',
            label: 'Service ends',
        },
    ]

    return (
        <div className="border border-gray-200
        rounded-xl p-4 space-y-4">

            <h3 className="font-bold text-lg">
                {name}
            </h3>

            {fields.map(({ key, label }) => (
                <label
                    key={key}
                    className="block text-sm text-gray-600"
                >
                    {label}

                    <input
                        type="time"
                        step={60}
                        value={times[key]}
                        disabled={saving || !ready}
                        onChange={e => {
                            setDraft({
                                ...times,
                                [key]: e.target.value,
                            })

                            setMessage('')
                        }}
                        className="block w-full mt-1
                        border border-gray-200 rounded-lg
                        p-3 text-gray-900
                        focus:outline-none focus:border-primary"
                    />
                </label>
            ))}

            {!valid && (
                <p className="text-sm text-red-600">
                    Cutoff must be before service start,
                    and service start must be before service end.
                </p>
            )}

            <button
                disabled={
                    !valid ||
                    !draft ||
                    saving ||
                    !ready
                }
                onClick={save}
                className="w-full flex justify-center
                items-center gap-2 bg-primary text-white
                rounded-lg py-3 font-medium
                cursor-pointer disabled:opacity-40
                disabled:cursor-not-allowed"
            >
                {saving ? (
                    <Loader2
                        size={16}
                        className="animate-spin"
                    />
                ) : (
                    <Save size={16} />
                )}

                {saving ? 'Saving...' : 'Save Schedule'}
            </button>

            <button
                disabled={saving || !ready}
                onClick={() => {
                    setDraft(null)
                    setMessage('')
                }}
                className="text-sm text-gray-500
                cursor-pointer hover:text-primary
                disabled:opacity-40"
            >
                Reload Current Timings
            </button>

            {message && (
                <div
                    role="status"
                    className={`flex items-start gap-2
                    rounded-lg p-3 text-sm ${
                        failed
                            ? 'bg-red-50 text-red-700'
                            : 'bg-green-50 text-green-700'
                    }`}
                >
                    {failed ? (
                        <AlertCircle
                            size={18}
                            className="shrink-0"
                        />
                    ) : (
                        <CheckCircle2
                            size={18}
                            className="shrink-0"
                        />
                    )}

                    {message}
                </div>
            )}

        </div>
    )
}

export default function MealScheduleSettings() {
    const { profile } = useAuth()

    const {
        schedules,
        ready,
    } = useMeals()

    if (profile?.role !== 'admin') {
        return null
    }

    return (
        <section className="bg-white border border-gray-200
        rounded-2xl p-6 space-y-5">

            <div className="flex items-center gap-3">

                <div className="bg-green-50 text-primary
                rounded-xl p-3">

                    <Settings2 size={24} />

                </div>

                <div>
                    <h2 className="text-xl font-bold">
                        Meal Schedule Settings
                    </h2>

                    <p className="text-sm text-gray-500">
                        Configure recurring daily timings · IST
                    </p>
                </div>

            </div>

            <div className="bg-amber-50 text-amber-800
            rounded-xl p-3 text-sm">

                Changes apply immediately, including today.
                Use only for prototype testing until historical
                schedules are implemented.

            </div>

            {!ready && (
                <div className="flex items-center gap-2
                text-sm text-gray-500">

                    <Loader2
                        size={16}
                        className="animate-spin"
                    />

                    Waiting for schedule synchronization...

                </div>
            )}

            <div className="grid md:grid-cols-3 gap-4">

                {meals.map(meal => {
                    const schedule = schedules[meal.id]

                    if (!schedule) return null

                    return (
                        <ScheduleEditor
                            key={meal.id}
                            row={schedule}
                            name={meal.type}
                            ready={ready}
                        />
                    )
                })}

            </div>

        </section>
    )
}
