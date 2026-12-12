import { printReport } from '../lib/printReport'
import { useEffect, useState } from 'react'

import {
    ChartNoAxesCombined,
    RefreshCw,
    Users,
    UserCheck,
    ClipboardCheck,
    UserX,
    AlertTriangle,
    Download,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

interface DailyParticipation {
    meal_date: string
    completed_sessions: number
    verified_sessions: number
    unavailable_sessions: number
    roster_total: number | null
    confirmed: number | null
    skipping: number | null
    pending: number | null
    checked_in: number | null
    no_shows: number | null
    declaration_coverage: number | null
    attendance_rate: number | null
}

interface Props {
    hostelId: string
    hostelName: string
}

function formatNumber(value: number | null) {

    return value === null
        ? '—'
        : Number(value).toLocaleString('en-IN')

}

function formatPercent(value: number | null) {

    return value === null
        ? '—'
        : `${Number(value).toFixed(1)}%`

}

export default function HostelParticipationReport({
    hostelId,
    hostelName,
}: Props) {

    const [days, setDays] = useState(7)
    const [enabled, setEnabled] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)
    const [loadedKey, setLoadedKey] = useState('')

    const [rows, setRows] =
        useState<DailyParticipation[]>([])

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
        setRows([])
        setLoadedKey('')

        async function load() {

            try {

                const { data, error } =
                    await supabase.rpc(
                        'get_hostel_participation_history',
                        {
                            p_hostel_id: hostelId,
                            p_days: days,
                        }
                    )

                if (error) throw error

                if (!active) return

                setRows(
                    (data ?? []) as DailyParticipation[]
                )

                setLoadedKey(requestKey)

            } catch (error) {

                console.error(
                    'Participation report error:',
                    error
                )

                if (active) {

                    setError(
                        'Unable to load participation history.'
                    )

                }

            } finally {

                if (active) setLoading(false)

            }

        }

        void load()

        return () => {
            active = false
        }

    }, [hostelId, days, enabled, requestKey])

    const totals = rows.reduce(
        (sum, row) => ({

            sessions:
                sum.sessions +
                Number(row.completed_sessions),

            verified:
                sum.verified +
                Number(row.verified_sessions),

            unavailable:
                sum.unavailable +
                Number(row.unavailable_sessions),

            roster:
                sum.roster +
                Number(row.roster_total ?? 0),

            confirmed:
                sum.confirmed +
                Number(row.confirmed ?? 0),

            skipping:
                sum.skipping +
                Number(row.skipping ?? 0),

            checkedIn:
                sum.checkedIn +
                Number(row.checked_in ?? 0),

            noShows:
                sum.noShows +
                Number(row.no_shows ?? 0),

        }),
        {
            sessions: 0,
            verified: 0,
            unavailable: 0,
            roster: 0,
            confirmed: 0,
            skipping: 0,
            checkedIn: 0,
            noShows: 0,
        }
    )

    const coverage =
        totals.roster > 0
            ? (
            totals.confirmed +
            totals.skipping
        ) / totals.roster * 100
            : null

    const attendance =
        totals.confirmed > 0
            ? totals.checkedIn /
            totals.confirmed * 100
            : null

    const metrics = [

        {
            label: 'Confirmed Meals',
            value: formatNumber(
                totals.verified > 0
                    ? totals.confirmed
                    : null
            ),
            Icon: Users,
        },

        {
            label: 'Declaration Coverage',
            value: formatPercent(coverage),
            Icon: ClipboardCheck,
        },

        {
            label: 'Recorded Attendance',
            value: formatPercent(attendance),
            Icon: UserCheck,
        },

        {
            label: 'Recorded No Shows',
            value: formatNumber(
                totals.verified > 0
                    ? totals.noShows
                    : null
            ),
            Icon: UserX,
        },

    ]

    function exportCsv(print = false) {

        if (!ready || !rows.length) return

        const header = [
            'Date',
            'Completed Sessions',
            'Verified Sessions',
            'Unavailable Sessions',
            'Roster Opportunities',
            'Confirmed Meals',
            'Skipped Meals',
            'Pending',
            'Checked In',
            'No Shows',
            'Declaration Coverage (%)',
            'Attendance Rate (%)',
        ]

        const records = rows.map(row => [

            row.meal_date,
            row.completed_sessions,
            row.verified_sessions,
            row.unavailable_sessions,
            row.roster_total,
            row.confirmed,
            row.skipping,
            row.pending,
            row.checked_in,
            row.no_shows,
            row.declaration_coverage,
            row.attendance_rate,

        ])

        if (print) {
            printReport({
                title: 'Historical Participation Report',
                subtitle: `${hostelName} - Last ${days} days`,
                rows: [header, ...records],
                notes: [
                    'Counts represent meal opportunities, not unique students.',
                    'Unverified historical rosters are excluded.',
                    'Attendance uses confirmed meals as the denominator.',
                ],
            })
            return
        }

        const csv = [header, ...records]
            .map(row =>
                row.map(value =>
                    `"${String(value ?? '').replace(/"/g, '""')}"`
                ).join(',')
            )
            .join('\r\n')

        const blob = new Blob(
            ['\uFEFF', csv],
            { type: 'text/csv;charset=utf-8;' }
        )

        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')

        link.href = url

        link.download =
            `MealCheck-${hostelId}-participation-${days}-days.csv`

        document.body.appendChild(link)
        link.click()
        link.remove()

        window.setTimeout(
            () => URL.revokeObjectURL(url),
            1000
        )

    }

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 md:p-6 space-y-6">

            <div className="flex flex-wrap items-center justify-between gap-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary rounded-xl p-3">

                        <ChartNoAxesCombined size={24} />

                    </div>

                    <div>

                        <h3 className="text-xl font-bold">

                            Participation Analytics

                        </h3>

                        <p className="text-sm text-gray-500 mt-1">

                            Historical meal demand and attendance

                        </p>

                    </div>

                </div>

                <div className="flex flex-wrap gap-2">

                    <select
                        aria-label="Participation reporting period"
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
                            setRefreshKey(value => value + 1)

                        }}
                        className="flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 text-primary text-sm font-semibold disabled:opacity-40"
                    >

                        <RefreshCw
                            size={16}
                            className={loading ? 'animate-spin' : ''}
                        />

                        {enabled ? 'Refresh' : 'Load Report'}

                    </button>

                </div>

            </div>

            {!enabled ? (

                <div className="bg-gray-50 rounded-xl p-6 text-center text-sm text-gray-500">

                    Load a report to explore historical meal
                    participation and attendance.

                </div>

            ) : error ? (

                <div
                    role="alert"
                    className="bg-red-50 text-red-700 rounded-xl p-4 text-sm"
                >

                    {error}

                </div>

            ) : !ready ? (

                <p role="status" className="text-sm text-gray-500 py-8 text-center">

                    Loading participation analytics...

                </p>

            ) : rows.length === 0 ? (

                <p className="text-sm text-gray-500 py-8 text-center">

                    No completed meal sessions in this period.

                </p>

            ) : (

                <>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

                        {metrics.map(item => (

                            <div
                                key={item.label}
                                className="bg-gray-50 rounded-xl p-4"
                            >

                                <item.Icon
                                    size={22}
                                    className="text-primary"
                                />

                                <p className="text-2xl font-bold mt-3">

                                    {item.value}

                                </p>

                                <p className="text-xs text-gray-500 mt-2">

                                    {item.label}

                                </p>

                            </div>

                        ))}

                    </div>

                    <p className="text-sm text-gray-600">

                        Verified historical rosters:
                        {' '}{totals.verified} of {totals.sessions}
                        {' '}completed sessions.

                    </p>

                    {totals.unavailable > 0 && (

                        <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 flex gap-3">

                            <AlertTriangle
                                size={20}
                                className="text-amber-600 shrink-0"
                            />

                            <p className="text-sm text-amber-800">

                                {totals.unavailable} sessions lack
                                verified historical rosters and are
                                excluded from participation totals
                                and rates.

                            </p>

                        </div>

                    )}

                    <div className="border border-gray-200 rounded-xl p-4 space-y-5">

                        <div>

                            <h4 className="font-bold">

                                Daily Participation Trends

                            </h4>

                            <div className="flex flex-wrap gap-4 mt-3 text-xs text-gray-500">

                                <span className="flex items-center gap-2">

                                    <span className="w-3 h-3 rounded bg-primary" />

                                    Declaration coverage

                                </span>

                                <span className="flex items-center gap-2">

                                    <span className="w-3 h-3 rounded bg-blue-500" />

                                    Recorded attendance

                                </span>

                            </div>

                        </div>

                        <div className="space-y-5 max-h-96 overflow-y-auto">

                            {rows.map(row => (

                                <div
                                    key={row.meal_date}
                                    className="space-y-2"
                                >

                                    <p className="text-sm font-medium">

                                        {row.meal_date}

                                    </p>

                                    {[
                                        {
                                            label: 'Coverage',
                                            value: row.declaration_coverage,
                                            color: 'bg-primary',
                                        },
                                        {
                                            label: 'Attendance',
                                            value: row.attendance_rate,
                                            color: 'bg-blue-500',
                                        },
                                    ].map(item => (

                                        <div
                                            key={item.label}
                                            className="flex items-center gap-3"
                                        >

                                            <span className="text-xs text-gray-500 w-20">

                                                {item.label}

                                            </span>

                                            <div className="flex-1 bg-gray-100 h-3 rounded-full overflow-hidden">

                                                {item.value !== null && (

                                                    <div
                                                        className={`h-full rounded-full ${item.color}`}
                                                        style={{
                                                            width: `${Math.min(
                                                                100,
                                                                Math.max(
                                                                    0,
                                                                    Number(item.value)
                                                                )
                                                            )}%`,
                                                        }}
                                                    />

                                                )}

                                            </div>

                                            <span className="text-xs font-medium w-14 text-right">

                                                {formatPercent(item.value)}

                                            </span>

                                        </div>

                                    ))}

                                </div>

                            ))}

                        </div>

                    </div>

                    <div className="overflow-x-auto border border-gray-200 rounded-xl">

                        <table className="w-full text-sm text-left whitespace-nowrap">

                            <thead className="bg-gray-50 text-gray-600">

                            <tr>

                                {[
                                    'Date',
                                    'Verified',
                                    'Confirmed',
                                    'Skipping',
                                    'Pending',
                                    'Checked In',
                                    'No Shows',
                                ].map(label => (

                                    <th
                                        key={label}
                                        className="px-4 py-3 font-semibold"
                                    >

                                        {label}

                                    </th>

                                ))}

                            </tr>

                            </thead>

                            <tbody className="divide-y divide-gray-100">

                            {rows.map(row => (

                                <tr key={row.meal_date}>

                                    <td className="px-4 py-3">

                                        {row.meal_date}

                                    </td>

                                    <td className="px-4 py-3">

                                        {row.verified_sessions}/
                                        {row.completed_sessions}

                                    </td>

                                    {[
                                        row.confirmed,
                                        row.skipping,
                                        row.pending,
                                        row.checked_in,
                                        row.no_shows,
                                    ].map((value, index) => (

                                        <td
                                            key={index}
                                            className="px-4 py-3"
                                        >

                                            {formatNumber(value)}

                                        </td>

                                    ))}

                                </tr>

                            ))}

                            </tbody>

                        </table>

                    </div>

                    <button
                        type="button"
                        onClick={() => exportCsv()}
                        className="flex items-center justify-center gap-2 bg-primary text-white rounded-xl px-5 py-3 text-sm font-semibold"
                    >

                        <Download size={18} />

                        Download Participation CSV

                    </button>

                <button
                    type="button"
                    disabled={!ready || !rows.length}
                    onClick={() => exportCsv(true)}
                    className="border border-gray-200 text-primary rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-40"
                >
                    Print Participation Report
                </button>


                    <p className="text-xs text-gray-500 leading-relaxed">

                        Counts represent meal participation
                        opportunities, not unique students.
                        Attendance is calculated using confirmed
                        meals as the denominator. Missing data
                        is not treated as zero.

                    </p>

                </>

            )}

        </section>

    )

}