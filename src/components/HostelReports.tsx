import { printReport } from '../lib/printReport'
import { useEffect, useState } from 'react'
import {
    Download,
    BarChart3,
    RefreshCw,
    Leaf,
    IndianRupee,
    Utensils,
    ClipboardCheck,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

import type {
    HostelMealAnalytics,
} from '../lib/admin'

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
}

interface Props {
    hostelId: string
    hostelName: string
    analytics: HostelMealAnalytics[]
    dataReady: boolean
    bufferPercent: number
}

type CsvValue = string | number | boolean | null

function csvCell(value: CsvValue): string {

    let text = value === null ? '' : String(value)

    // Prevent spreadsheet formula injection.
    if (
        typeof value === 'string' &&
        /^[\s]*[=+\-@]|^[\t\r\n]/.test(text)
    ) {
        text = "'" + text
    }

    return `"${text.replace(/"/g, '""')}"`
}

function downloadCsv(
    filename: string,
    rows: CsvValue[][]
) {

    const content = rows
        .map(row => row.map(csvCell).join(','))
        .join('\r\n')

    const blob = new Blob(
        ['\uFEFF', content],
        { type: 'text/csv;charset=utf-8;' }
    )

    const url = URL.createObjectURL(blob)

    const link = document.createElement('a')

    link.href = url
    link.download = filename

    document.body.appendChild(link)
    link.click()
    link.remove()

    window.setTimeout(
        () => URL.revokeObjectURL(url),
        1000
    )
}

function formatNumber(value: number) {

    return value.toLocaleString('en-IN', {
        maximumFractionDigits: 2,
    })

}

function formatCurrency(value: number) {

    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2,
    }).format(value)

}

export default function HostelReports({
                                          hostelId,
                                          hostelName,
                                          analytics,
                                          dataReady,
                                          bufferPercent,
                                      }: Props) {

    const [days, setDays] = useState(7)

    const [enabled, setEnabled] = useState(false)

    const [records, setRecords] =
        useState<WasteRecord[]>([])

    const [loading, setLoading] = useState(false)

    const [error, setError] = useState('')

    const [refreshKey, setRefreshKey] = useState(0)

    const [loadedKey, setLoadedKey] = useState('')

    const requestKey =
        `${hostelId}:${days}:${refreshKey}`

    const ready =
        enabled &&
        !loading &&
        !error &&
        loadedKey === requestKey

    useEffect(() => {

        if (!enabled) return

        let active = true

        setLoading(true)
        setError('')
        setRecords([])
        setLoadedKey('')

        async function loadReport() {

            try {

                const { data, error } =
                    await supabase.rpc(
                        'get_hostel_waste_history',
                        {
                            p_hostel_id: hostelId,
                            p_days: days,
                        }
                    )

                if (error) throw error

                if (!active) return

                setRecords(
                    (data ?? []) as WasteRecord[]
                )

                setLoadedKey(requestKey)

            } catch (error) {

                console.error(
                    'Report loading error:',
                    error
                )

                if (active) {

                    setError(
                        'Unable to load the report. Please try again.'
                    )

                }

            } finally {

                if (active) setLoading(false)

            }

        }

        void loadReport()

        return () => {
            active = false
        }

    }, [hostelId, days, enabled, requestKey])

    const recorded = records.filter(
        row => row.recorded
    )

    const prepared = recorded.reduce(
        (sum, row) =>
            sum + Number(row.prepared_portions ?? 0),
        0
    )

    const served = recorded.reduce(
        (sum, row) =>
            sum + Number(row.served_portions ?? 0),
        0
    )

    const waste = recorded.reduce(
        (sum, row) =>
            sum + Number(row.discarded_weight_kg ?? 0),
        0
    )

    const costRecords = recorded.filter(
        row => row.estimated_surplus_cost !== null
    )

    const cost = costRecords.reduce(
        (sum, row) =>
            sum + Number(row.estimated_surplus_cost),
        0
    )

    const coverage = records.length > 0
        ? recorded.length / records.length * 100
        : null

    const utilization = prepared > 0
        ? served / prepared * 100
        : null

    // Group recorded waste by meal date.
    // Missing records are not interpreted as zero waste.

    const dailyMap = new Map<string, number>()

    for (const row of recorded) {

        dailyMap.set(
            row.meal_date,
            (dailyMap.get(row.meal_date) ?? 0) +
            Number(row.discarded_weight_kg ?? 0)
        )

    }

    const trend = Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))

    const maxWaste = Math.max(
        1,
        ...trend.map(([, value]) => value)
    )

    const safeHostelName = hostelName
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 80)

    function exportOperations(print = false) {

        if (!dataReady || !analytics.length) return

        const rows: CsvValue[][] = [

            [
                'Hostel',
                'Meal Date',
                'Meal',
                'Phase',
                'Roster Status',
                'Meal Roster',
                'Confirmed Eating',
                'Skipping',
                'No Response',
                'Checked In',
                'Awaiting Check-In',
                'No Shows',
                'Attendance Rate (%)',
                'Preparation Buffer (%)',
                'Recommended Portions',
                'Estimated Avoidable Portions',
            ],

            ...analytics.map(row => [

                hostelName,
                row.meal_date,
                row.meal_id,
                row.phase,
                row.roster_status,
                row.total_students,
                row.confirmed_students,
                row.skipping_students,
                row.pending_students,
                row.checked_in_students,
                row.awaiting_checkin,
                row.no_show_students,
                row.attendance_rate,
                bufferPercent,
                row.recommended_portions,
                row.potential_portions_saved,

            ]),

        ]

        if (print) {
            printReport({
                title: 'Daily Operations Report',
                subtitle: hostelName,
                rows,
                notes: [
                    'Preparation recommendations are estimates.',
                    'Missing historical data is represented by a dash.',
                ],
            })
            return
        }

        downloadCsv(
            `MealCheck-${safeHostelName}-operations-${analytics[0].meal_date}.csv`,
            rows
        )

    }

    function exportWaste(print = false) {

        if (!ready || !records.length) return

        const rows: CsvValue[][] = [

            [
                'Hostel',
                'Date',
                'Meal',
                'Menu',
                'Recorded',
                'Prepared Portions',
                'Served Portions',
                'Surplus Portions',
                'Discarded Food (kg)',
                'Cost Per Portion (INR)',
                'Estimated Surplus Cost (INR)',
                'Utilization (%)',
            ],

            ...records.map(row => [

                hostelName,
                row.meal_date,
                row.meal_id,
                row.menu_title,
                row.recorded,
                row.prepared_portions,
                row.served_portions,
                row.surplus_portions,
                row.discarded_weight_kg,
                row.cost_per_portion,
                row.estimated_surplus_cost,
                row.utilization_percent,

            ]),

        ]

        if (print) {
            printReport({
                title: 'Sustainability Report',
                subtitle: `${hostelName} - Last ${days} days`,
                rows,
                notes: [
                    'Missing records do not represent zero waste.',
                    'Estimated surplus cost is not verified financial loss.',
                ],
            })
            return
        }

        downloadCsv(
            `MealCheck-${safeHostelName}-waste-${days}-days.csv`,
            rows
        )

    }

    const metrics = [

        {
            label: 'Recorded Food Waste',
            value: recorded.length
                ? `${formatNumber(waste)} kg`
                : '—',
            Icon: Leaf,
        },

        {
            label: 'Estimated Surplus Cost',
            value: costRecords.length
                ? formatCurrency(cost)
                : '—',
            Icon: IndianRupee,
        },

        {
            label: 'Portion Utilization',
            value: utilization !== null
                ? `${utilization.toFixed(1)}%`
                : '—',
            Icon: Utensils,
        },

        {
            label: 'Reporting Coverage',
            value: coverage !== null
                ? `${coverage.toFixed(1)}%`
                : '—',
            Icon: ClipboardCheck,
        },

    ]

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 md:p-6 space-y-6">

            <div className="flex flex-wrap items-center justify-between gap-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary p-3 rounded-xl">

                        <BarChart3 size={25} />

                    </div>

                    <div>

                        <h3 className="text-xl font-bold">
                            Management Reports
                        </h3>

                        <p className="text-sm text-gray-500 mt-1">
                            {hostelName} · Operational insights
                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    disabled={!dataReady || !analytics.length}
                    onClick={() => exportOperations()}
                    className="flex items-center gap-2 bg-primary text-white rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-40"
                >

                    <Download size={18} />

                    Export Today's Operations

                </button>

                <button
                    type="button"
                    disabled={!dataReady || !analytics.length}
                    onClick={() => exportOperations(true)}
                    className="border border-gray-200 text-primary rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-40"
                >
                    Print Operations Report
                </button>


            </div>

            <div className="border-t border-gray-100 pt-5">

                <div className="flex flex-wrap items-center justify-between gap-3">

                    <div>

                        <h4 className="font-bold">
                            Sustainability Report
                        </h4>

                        <p className="text-xs text-gray-500 mt-1">
                            Based on recorded food waste and meal portions.
                        </p>

                    </div>

                    <div className="flex flex-wrap gap-2">

                        <select
                            aria-label="Reporting period"
                            value={days}
                            onChange={event =>
                                setDays(Number(event.target.value))
                            }
                            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                        >

                            <option value={7}>Last 7 days</option>
                            <option value={30}>Last 30 days</option>
                            <option value={90}>Last 90 days</option>

                        </select>

                        <button
                            type="button"
                            disabled={loading}
                            onClick={() => {

                                setEnabled(true)

                                setRefreshKey(
                                    previous => previous + 1
                                )

                            }}
                            className="flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 text-sm font-semibold text-primary disabled:opacity-40"
                        >

                            <RefreshCw
                                size={16}
                                className={loading
                                    ? 'animate-spin'
                                    : ''}
                            />

                            {enabled ? 'Refresh' : 'Load Report'}

                        </button>

                    </div>

                </div>

            </div>

            {!enabled ? (

                <div className="bg-gray-50 rounded-xl p-6 text-center text-sm text-gray-500">

                    Select a reporting period and load your
                    hostel's sustainability report.

                </div>

            ) : error ? (

                <div
                    role="alert"
                    className="bg-red-50 text-red-700 rounded-xl p-4 text-sm"
                >

                    {error}

                </div>

            ) : !ready ? (

                <p
                    role="status"
                    className="text-center text-sm text-gray-500 py-8"
                >

                    Loading report...

                </p>

            ) : (

                <>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

                        {metrics.map(item => (

                            <div
                                key={item.label}
                                className="bg-gray-50 rounded-xl p-4 min-w-0"
                            >

                                <item.Icon
                                    size={22}
                                    className="text-primary"
                                />

                                <p className="text-xl md:text-2xl font-bold mt-3 break-words">

                                    {item.value}

                                </p>

                                <p className="text-xs text-gray-500 mt-2">

                                    {item.label}

                                </p>

                            </div>

                        ))}

                    </div>

                    <div className="bg-gray-50 rounded-xl p-4 text-sm text-gray-600 space-y-2">

                        <p>

                            Waste records: {recorded.length} of {records.length}
                            {' '}completed meal sessions in this report.

                        </p>

                        <p>

                            Cost information available for
                            {' '}{costRecords.length} of {recorded.length}
                            {' '}recorded sessions.

                        </p>

                        <p className="text-xs text-gray-500">

                            Missing records do not represent zero waste.
                            Estimated surplus cost is not verified financial loss
                            or actual savings.

                        </p>

                    </div>

                    <div className="border border-gray-200 rounded-xl p-4">

                        <h4 className="font-bold">

                            Daily Recorded Food Waste

                        </h4>

                        <p className="text-xs text-gray-500 mt-1">

                            Only dates with recorded waste are displayed.
                            Daily totals may contain incomplete meal records.

                        </p>

                        {trend.length === 0 ? (

                            <p className="text-sm text-gray-400 text-center py-8">

                                No recorded food waste for this period.

                            </p>

                        ) : (

                            <div className="space-y-4 mt-5 max-h-96 overflow-y-auto">

                                {trend.map(([date, value]) => (

                                    <div key={date}>

                                        <div className="flex justify-between gap-2 text-xs text-gray-600 mb-2">

                                            <span>{date}</span>

                                            <span className="font-semibold">

                                                {formatNumber(value)} kg

                                            </span>

                                        </div>

                                        <div className="h-3 bg-gray-100 rounded-full overflow-hidden">

                                            <div
                                                className="h-full bg-primary rounded-full"
                                                style={{
                                                    width: `${value / maxWaste * 100}%`,
                                                }}
                                            />

                                        </div>

                                    </div>

                                ))}

                            </div>

                        )}

                    </div>

                    <button
                        type="button"
                        disabled={!records.length}
                        onClick={() => exportWaste()}
                        className="w-full sm:w-auto flex justify-center items-center gap-2 bg-primary text-white rounded-xl px-5 py-3 text-sm font-semibold disabled:opacity-40"
                    >

                        <Download size={18} />

                        Download Sustainability CSV

                    </button>

                <button
                    type="button"
                    disabled={!ready || !records.length}
                    onClick={() => exportWaste(true)}
                    className="border border-gray-200 text-primary rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-40"
                >
                    Print Sustainability Report
                </button>


                </>

            )}

        </section>

    )

}