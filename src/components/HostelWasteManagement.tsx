import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
    Leaf,
    RefreshCw,
    Loader2,
    Save,
    AlertCircle,
    CheckCircle2,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

interface Props {
    hostelId: string
}

interface WasteRecord {
    session_id: string
    meal_id: string
    meal_date: string
    menu_title: string | null
    recorded: boolean
    prepared_portions: number | null
    served_portions: number | null
    surplus_portions: number | null
    discarded_weight_kg: number | null
    cost_per_portion: number | null
    estimated_surplus_cost: number | null
    utilization_percent: number | null
    notes: string | null
}

interface WasteForm {
    prepared: string
    served: string
    discarded: string
    cost: string
    notes: string
}

const emptyForm: WasteForm = {
    prepared: '',
    served: '',
    discarded: '',
    cost: '',
    notes: '',
}

function toForm(record?: WasteRecord): WasteForm {
    if (!record) return { ...emptyForm }

    return {
        prepared: String(record.prepared_portions ?? ''),
        served: String(record.served_portions ?? ''),
        discarded: String(record.discarded_weight_kg ?? ''),
        cost: String(record.cost_per_portion ?? ''),
        notes: record.notes ?? '',
    }
}

const money = (value: number) =>
    new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
    }).format(value)

const formatNumber = (value: number) =>
    value.toLocaleString('en-IN', {
        maximumFractionDigits: 3,
    })

export default function HostelWasteManagement({
                                                  hostelId,
                                              }: Props) {

    const [records, setRecords] = useState<WasteRecord[]>([])
    const [days, setDays] = useState(30)
    const [selectedId, setSelectedId] = useState('')
    const [form, setForm] = useState<WasteForm>(emptyForm)

    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [refreshKey, setRefreshKey] = useState(0)
    const [loadedKey, setLoadedKey] = useState('')

    const [loadError, setLoadError] = useState('')
    const [saveError, setSaveError] = useState('')
    const [success, setSuccess] = useState('')

    const busy = useRef(false)
    const selectionRef = useRef('')

    const requestKey = `${hostelId}:${days}:${refreshKey}`

    const ready =
        !loading &&
        !loadError &&
        loadedKey === requestKey

    const selected = records.find(
        row => row.session_id === selectedId
    )

    const recorded = records.filter(row => row.recorded)

    const totalPrepared = recorded.reduce(
        (sum, row) => sum + Number(row.prepared_portions ?? 0),
        0
    )

    const totalServed = recorded.reduce(
        (sum, row) => sum + Number(row.served_portions ?? 0),
        0
    )

    const totalDiscarded = recorded.reduce(
        (sum, row) => sum + Number(row.discarded_weight_kg ?? 0),
        0
    )

    const knownCosts = recorded.filter(
        row => row.estimated_surplus_cost !== null
    )

    const totalCost = knownCosts.reduce(
        (sum, row) => sum + Number(row.estimated_surplus_cost),
        0
    )

    const changed =
        JSON.stringify(form) !== JSON.stringify(toForm(selected))

    const prepared = Number(form.prepared)
    const served = Number(form.served)
    const discarded = Number(form.discarded)
    const cost = Number(form.cost)

    const validPortions =
        form.prepared.trim() !== '' &&
        form.served.trim() !== '' &&
        Number.isInteger(prepared) &&
        Number.isInteger(served) &&
        prepared >= 0 &&
        prepared <= 100000 &&
        served >= 0 &&
        served <= prepared

    const validWeight =
        /^\d+(\.\d{1,3})?$/.test(form.discarded) &&
        Number.isFinite(discarded) &&
        discarded >= 0 &&
        discarded <= 100000

    const validCost =
        form.cost.trim() === '' ||
        (
            /^\d+(\.\d{1,2})?$/.test(form.cost) &&
            Number.isFinite(cost) &&
            cost >= 0 &&
            cost <= 100000
        )

    const valid =
        validPortions &&
        validWeight &&
        validCost &&
        form.notes.length <= 1000

    useEffect(() => {

        let active = true

        setLoading(true)
        setLoadError('')
        setLoadedKey('')

        async function load() {

            try {

                const { data, error } = await supabase.rpc(
                    'get_hostel_waste_history',
                    {
                        p_hostel_id: hostelId,
                        p_days: days,
                    }
                )

                if (error) throw error
                if (!active) return

                const rows = (data ?? []) as WasteRecord[]

                const next =
                    rows.find(
                        row => row.session_id === selectionRef.current
                    ) ||
                    rows.find(row => !row.recorded) ||
                    rows[0]

                setRecords(rows)
                setSelectedId(next?.session_id ?? '')
                selectionRef.current = next?.session_id ?? ''
                setForm(toForm(next))
                setLoadedKey(requestKey)

            } catch {

                if (!active) return

                setRecords([])
                setSelectedId('')
                setForm({ ...emptyForm })
                setLoadError('Unable to load waste records.')

            } finally {

                if (active) setLoading(false)

            }
        }

        void load()

        return () => {
            active = false
        }

    }, [hostelId, days, refreshKey, requestKey])

    function allowNavigation() {

        if (busy.current) return false

        return !changed ||
            window.confirm('Discard unsaved waste record changes?')
    }

    function selectRecord(id: string) {

        if (!allowNavigation()) return

        const record = records.find(
            row => row.session_id === id
        )

        selectionRef.current = id

        setSelectedId(id)
        setForm(toForm(record))
        setSuccess('')
        setSaveError('')
    }

    function updateField(
        field: keyof WasteForm,
        value: string
    ) {

        setForm(previous => ({
            ...previous,
            [field]: value,
        }))

        setSuccess('')
        setSaveError('')
    }

    function refresh() {

        if (!allowNavigation()) return

        setSuccess('')
        setSaveError('')
        setRefreshKey(previous => previous + 1)
    }

    async function save(event: FormEvent<HTMLFormElement>) {

        event.preventDefault()

        if (
            busy.current ||
            !ready ||
            !selected ||
            !valid ||
            !changed
        ) return

        if (
            selected.recorded &&
            !window.confirm('Save corrections to this record?')
        ) return

        busy.current = true
        setSaving(true)
        setSaveError('')
        setSuccess('')

        try {

            const { error } = await supabase.rpc(
                'record_hostel_meal_waste',
                {
                    p_session_id: selected.session_id,
                    p_prepared_portions: prepared,
                    p_served_portions: served,
                    p_discarded_weight_kg: discarded,
                    p_cost_per_portion:
                        form.cost.trim() === '' ? null : cost,
                    p_notes: form.notes.trim(),
                }
            )

            if (error) throw error

            setSuccess('Waste measurements saved successfully.')
            setRefreshKey(previous => previous + 1)

        } catch {

            setSaveError(
                'Unable to confirm save. Refresh before retrying.'
            )

        } finally {

            busy.current = false
            setSaving(false)

        }
    }

    const inputClass =
        'w-full border border-gray-200 bg-gray-50 rounded-xl p-3 mt-2 outline-none focus:border-primary disabled:opacity-50'

    const metrics = [
        {
            label: 'Prepared portions',
            value: recorded.length
                ? formatNumber(totalPrepared)
                : '—',
        },
        {
            label: 'Served portions',
            value: recorded.length
                ? formatNumber(totalServed)
                : '—',
        },
        {
            label: 'Surplus portions',
            value: recorded.length
                ? formatNumber(totalPrepared - totalServed)
                : '—',
        },
        {
            label: 'Discarded food',
            value: recorded.length
                ? `${formatNumber(totalDiscarded)} kg`
                : '—',
        },
        {
            label: 'Portion utilization',
            value: totalPrepared > 0
                ? `${(totalServed / totalPrepared * 100).toFixed(1)}%`
                : '—',
        },
        {
            label: 'Estimated surplus cost',
            value: knownCosts.length
                ? money(totalCost)
                : '—',
        },
    ]

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-6">

            <div className="flex items-center justify-between gap-3">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary p-3 rounded-xl">
                        <Leaf size={24} />
                    </div>

                    <div>

                        <h2 className="text-xl font-bold">
                            Food Waste Management
                        </h2>

                        <p className="text-sm text-gray-500 mt-1">
                            Record actual food preparation and waste.
                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    onClick={refresh}
                    disabled={loading || saving}
                    aria-label="Refresh waste records"
                    className="border rounded-xl p-3 disabled:opacity-40"
                >
                    <RefreshCw
                        size={20}
                        className={loading ? 'animate-spin' : ''}
                    />
                </button>

            </div>

            <label className="block">

                <span className="text-sm font-medium">
                    Reporting period
                </span>

                <select
                    value={days}
                    disabled={saving || loading}
                    onChange={event => {

                        if (!allowNavigation()) return

                        setDays(Number(event.target.value))
                        setSuccess('')
                        setSaveError('')

                    }}
                    className={inputClass}
                >
                    <option value={1}>Today</option>
                    <option value={7}>Last 7 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={90}>Last 90 days</option>
                </select>

            </label>

            {loading ? (

                <div className="text-center py-10">

                    <Loader2 className="animate-spin mx-auto text-primary" />

                    <p className="text-sm text-gray-500 mt-3">
                        Loading waste records...
                    </p>

                </div>

            ) : loadError ? (

                <div role="alert" className="bg-red-50 text-red-700 p-4 rounded-xl">

                    {loadError}

                    <button
                        type="button"
                        onClick={refresh}
                        className="block underline mt-2"
                    >
                        Try again
                    </button>

                </div>

            ) : ready && (

                <>

                    <div className="bg-green-50 rounded-xl p-4">

                        <div className="flex justify-between">

                            <p className="text-sm font-medium text-green-700">
                                Reporting coverage
                            </p>

                            <p className="font-bold text-green-700">
                                {recorded.length}/{records.length}
                            </p>

                        </div>

                        <div className="bg-green-100 h-2 rounded-full mt-3 overflow-hidden">

                            <div
                                className="bg-primary h-full rounded-full"
                                style={{
                                    width: `${records.length
                                        ? recorded.length / records.length * 100
                                        : 0}%`,
                                }}
                            />

                        </div>

                        <p className="text-xs text-gray-500 mt-2">
                            Completed, generated meal sessions only.
                            Missing records are excluded from totals.
                        </p>

                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">

                        {metrics.map(metric => (

                            <div
                                key={metric.label}
                                className="border border-gray-200 rounded-xl p-4"
                            >

                                <p className="text-xs text-gray-500">
                                    {metric.label}
                                </p>

                                <p className="text-xl font-bold mt-2">
                                    {metric.value}
                                </p>

                            </div>

                        ))}

                    </div>

                    <p className="text-xs text-gray-500">
                        Preparation costs available for {knownCosts.length}
                        {' '}of {recorded.length} recorded meals.
                        Estimated surplus cost is not actual financial savings.
                    </p>

                    {records.length === 0 ? (

                        <div className="bg-gray-50 p-6 rounded-xl text-center text-sm text-gray-500">
                            No completed meal sessions available.
                        </div>

                    ) : (

                        <form
                            onSubmit={save}
                            className="border border-gray-200 rounded-2xl p-5 space-y-4"
                        >

                            <h3 className="font-bold text-lg">
                                Record Meal Measurements
                            </h3>

                            <label className="block">

                                <span className="text-sm font-medium">
                                    Completed meal
                                </span>

                                <select
                                    value={selectedId}
                                    onChange={event =>
                                        selectRecord(event.target.value)
                                    }
                                    disabled={saving}
                                    className={inputClass}
                                >

                                    {records.map(record => (

                                        <option
                                            key={record.session_id}
                                            value={record.session_id}
                                        >

                                            {record.meal_date} — {record.meal_id}
                                            {record.recorded
                                                ? ' (Recorded)'
                                                : ' (Pending)'}

                                        </option>

                                    ))}

                                </select>

                            </label>

                            {selected?.menu_title && (

                                <p className="text-sm text-gray-500">
                                    Menu: {selected.menu_title}
                                </p>

                            )}

                            <div className="grid sm:grid-cols-2 gap-4">

                                {([
                                    ['prepared', 'Prepared portions', '1'],
                                    ['served', 'Served portions', '1'],
                                    ['discarded', 'Discarded food (kg)', '0.001'],
                                    ['cost', 'Cost per portion (₹)', '0.01'],
                                ] as const).map(([field, label, step]) => (

                                    <label key={field} className="block">

                                        <span className="text-sm font-medium">
                                            {label}
                                        </span>

                                        <input
                                            type="number"
                                            min="0"
                                            max="100000"
                                            step={step}
                                            required={field !== 'cost'}
                                            value={form[field]}
                                            disabled={saving}
                                            placeholder={
                                                field === 'cost'
                                                    ? 'Optional'
                                                    : 'Enter measurement'
                                            }
                                            onChange={event =>
                                                updateField(
                                                    field,
                                                    event.target.value
                                                )
                                            }
                                            className={inputClass}
                                        />

                                    </label>

                                ))}

                            </div>

                            <label className="block">

                                <span className="text-sm font-medium">
                                    Staff notes
                                </span>

                                <textarea
                                    rows={3}
                                    maxLength={1000}
                                    value={form.notes}
                                    disabled={saving}
                                    onChange={event =>
                                        updateField(
                                            'notes',
                                            event.target.value
                                        )
                                    }
                                    className={inputClass}
                                />

                            </label>

                            {validPortions && (

                                <div className="grid grid-cols-2 gap-3 bg-gray-50 p-4 rounded-xl">

                                    <div>

                                        <p className="text-xs text-gray-500">
                                            Surplus portions
                                        </p>

                                        <p className="text-xl font-bold mt-2">
                                            {prepared - served}
                                        </p>

                                    </div>

                                    <div>

                                        <p className="text-xs text-gray-500">
                                            Estimated surplus cost
                                        </p>

                                        <p className="text-xl font-bold mt-2">
                                            {form.cost !== '' && validCost
                                                ? money((prepared - served) * cost)
                                                : 'Unknown'}
                                        </p>

                                    </div>

                                </div>

                            )}

                            {!validPortions &&
                                form.prepared !== '' &&
                                form.served !== '' && (

                                    <p className="text-sm text-red-600">
                                        Served portions cannot exceed prepared portions.
                                        Enter nonnegative whole numbers.
                                    </p>

                                )}

                            {saveError && (

                                <div role="alert" className="bg-red-50 text-red-700 rounded-xl p-3 flex gap-2 text-sm">

                                    <AlertCircle size={18} className="shrink-0" />

                                    {saveError}

                                </div>

                            )}

                            {success && (

                                <div role="status" className="bg-green-50 text-green-700 rounded-xl p-3 flex gap-2 text-sm">

                                    <CheckCircle2 size={18} className="shrink-0" />

                                    {success}

                                </div>

                            )}

                            <button
                                type="submit"
                                disabled={
                                    !valid ||
                                    saving ||
                                    !changed ||
                                    !selected
                                }
                                className="w-full bg-primary text-white font-semibold rounded-xl py-3 flex items-center justify-center gap-2 disabled:opacity-40"
                            >

                                {saving
                                    ? <Loader2 size={18} className="animate-spin" />
                                    : <Save size={18} />}

                                {saving
                                    ? 'Saving...'
                                    : selected?.recorded
                                        ? 'Update Waste Record'
                                        : 'Save Waste Record'}

                            </button>

                        </form>

                    )}

                    <div>

                        <h3 className="font-bold mb-4">
                            Waste Record History
                        </h3>

                        <div className="overflow-x-auto border rounded-xl">

                            <table className="w-full text-sm min-w-[750px]">

                                <thead className="bg-gray-50">

                                <tr>

                                    {[
                                        'Date',
                                        'Meal',
                                        'Prepared',
                                        'Served',
                                        'Surplus',
                                        'Waste (kg)',
                                        'Surplus cost',
                                        'Action',
                                    ].map(label => (

                                        <th
                                            key={label}
                                            className="text-left p-3"
                                        >
                                            {label}
                                        </th>

                                    ))}

                                </tr>

                                </thead>

                                <tbody>

                                {records.map(record => (

                                    <tr
                                        key={record.session_id}
                                        className="border-t"
                                    >

                                        <td className="p-3">
                                            {record.meal_date}
                                        </td>

                                        <td className="p-3 capitalize">
                                            {record.meal_id}
                                        </td>

                                        <td className="p-3">
                                            {record.prepared_portions ?? '—'}
                                        </td>

                                        <td className="p-3">
                                            {record.served_portions ?? '—'}
                                        </td>

                                        <td className="p-3">
                                            {record.surplus_portions ?? '—'}
                                        </td>

                                        <td className="p-3">
                                            {record.discarded_weight_kg ?? '—'}
                                        </td>

                                        <td className="p-3">

                                            {record.estimated_surplus_cost !== null
                                                ? money(Number(record.estimated_surplus_cost))
                                                : '—'}

                                        </td>

                                        <td className="p-3">

                                            <button
                                                type="button"
                                                disabled={saving}
                                                onClick={() =>
                                                    selectRecord(
                                                        record.session_id
                                                    )
                                                }
                                                className="text-primary underline font-medium"
                                            >

                                                {record.recorded
                                                    ? 'Edit'
                                                    : 'Record'}

                                            </button>

                                        </td>

                                    </tr>

                                ))}

                                </tbody>

                            </table>

                        </div>

                    </div>

                    <p className="text-xs text-gray-500 leading-relaxed">
                        Surplus portions and discarded food are separate
                        measurements. QR attendance does not automatically
                        determine served portions.
                    </p>

                </>

            )}

        </section>
    )
}