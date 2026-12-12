import  useUnreadNotifications  from '../../hooks/useUnreadNotifications'
import ThemeToggle from '../../components/ThemeToggle'
import NotificationCentre from '../../components/NotificationCentre'
import HostelReports from '../../components/HostelReports'
import HostelParticipationReport from '../../components/HostelParticipationReport'
import { useEffect, useState } from 'react'

import {
    Users,
    CheckCircle2,
    XCircle,
    Clock,
    ChefHat,
    Leaf,
    LogOut,
    Building2,
    RefreshCw,
    Loader2,
    AlertCircle,
    UserCheck,
    UserX,
    Star,
    CalendarDays,
    LayoutDashboard,
    Bell,
    Utensils,
    QrCode,
    BarChart3,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'

import Logo from '../../components/Logo'
import HostelMenuManagement from '../../components/HostelMenuManagement'
import HostelQRAttendance from '../../components/HostelQRAttendance'
import HostelWasteManagement from '../../components/HostelWasteManagement'
import StudentManagement from '../../components/StudentManagement'
import HostelMealManagement from '../../components/HostelMealManagement'

import {
    fetchManagedHostels,
    fetchHostelAnalytics,
    fetchFeedbackSummary,
    fetchStudentStatistics,
} from '../../lib/admin'

import type {
    Hostel,
    HostelMealAnalytics,
    StudentStatistics,
    FeedbackSummary,
} from '../../lib/admin'

const workspaces = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'students', label: 'Students', Icon: Users },
    { id: 'meals', label: 'Meal Management', Icon: CalendarDays },
    { id: 'menus', label: 'Menus', Icon: Utensils },
    { id: 'attendance', label: 'QR Attendance', Icon: QrCode },
    { id: 'sustainability', label: 'Sustainability', Icon: Leaf },
    { id: 'reports', label: 'Reports', Icon: BarChart3 },
    { id: 'notifications', label: 'Notifications', Icon: Bell },
] as const

type Workspace = typeof workspaces[number]['id']

const mealOptions = [
    { id: 'breakfast', label: 'Breakfast' },
    { id: 'lunch', label: 'Lunch' },
    { id: 'dinner', label: 'Dinner' },
]

function displayNumber(
    value: number | null | undefined
): string {

    if (value === null || value === undefined) {
        return '—'
    }

    return Number(value).toLocaleString('en-IN')
}

export default function AdminDashboard() {

    const navigate = useNavigate()

    const { user, profile, logout: signOut } = useAuth()

    const userId = user?.id

    const unreadNotifications = useUnreadNotifications()

    const [workspace, setWorkspace] =
        useState<Workspace>('overview')

    function openWorkspace(value: Workspace) {

        setWorkspace(value)

        window.scrollTo({
            top: 0,
            behavior: 'auto',
        })

    }

    const [hostels, setHostels] =
        useState<Hostel[]>([])

    const [selectedHostel, setSelectedHostel] =
        useState('')

    const [selectedMeal, setSelectedMeal] =
        useState('breakfast')

    const [analytics, setAnalytics] =
        useState<HostelMealAnalytics[]>([])

    const [studentStats, setStudentStats] =
        useState<StudentStatistics | null>(null)

    const [feedback, setFeedback] =
        useState<FeedbackSummary | null>(null)

    const [bufferPercent, setBufferPercent] =
        useState(5)

    const [hostelsLoading, setHostelsLoading] =
        useState(true)

    const [loading, setLoading] =
        useState(true)

    const [refreshing, setRefreshing] =
        useState(false)

    const [loggingOut, setLoggingOut] =
        useState(false)

    const [hostelError, setHostelError] =
        useState('')

    const [error, setError] =
        useState('')

    const [refreshKey, setRefreshKey] =
        useState(0)

    const [hostelRefreshKey, setHostelRefreshKey] =
        useState(0)

    const [loadedKey, setLoadedKey] =
        useState('')

    const dashboardKey =
        `${userId}:${selectedHostel}:${bufferPercent}`

    const dataReady =
        !loading &&
        !error &&
        loadedKey === dashboardKey

    // Load hostels accessible to this administrator.

    useEffect(() => {

        let active = true

        setHostels([])
        setSelectedHostel('')
        setHostelsLoading(true)
        setHostelError('')

        if (!userId) {

            setHostelsLoading(false)

            return
        }

        async function loadHostels() {

            try {

                const rows = await fetchManagedHostels()

                if (!active) return

                setHostels(rows)

                setSelectedHostel(
                    rows[0]?.id ?? ''
                )

            } catch (error) {

                console.error(
                    'Hostel loading error:',
                    error
                )

                if (active) {

                    setHostelError(
                        'Unable to load your institution hostels.'
                    )
                }

            } finally {

                if (active) {
                    setHostelsLoading(false)
                }

            }
        }

        void loadHostels()

        return () => {
            active = false
        }

    }, [userId, hostelRefreshKey])

    // Synchronize real analytics for the selected hostel.

    useEffect(() => {

        let active = true
        let fetching = false

        setAnalytics([])
        setStudentStats(null)
        setFeedback(null)
        setLoadedKey('')
        setLoading(true)
        setError('')

        if (!userId || !selectedHostel) {

            setLoading(false)

            return
        }

        async function refresh() {

            if (!active || fetching) return

            fetching = true

            setRefreshing(true)

            try {

                const [
                    mealRows,
                    statistics,
                    feedbackSummary,
                ] = await Promise.all([

                    fetchHostelAnalytics(
                        selectedHostel,
                        bufferPercent
                    ),

                    fetchStudentStatistics(
                        selectedHostel
                    ),

                    fetchFeedbackSummary(
                        selectedHostel,
                        7
                    ),

                ])

                if (!active) return

                setAnalytics(mealRows)
                setStudentStats(statistics)
                setFeedback(feedbackSummary)

                setLoadedKey(dashboardKey)
                setError('')

            } catch (error) {

                console.error(
                    'Administrator synchronization error:',
                    error
                )

                if (active) {

                    setError(
                        'Unable to synchronize administrator data. Please refresh.'
                    )

                    setLoadedKey('')
                }

            } finally {

                fetching = false

                if (active) {

                    setLoading(false)
                    setRefreshing(false)

                }
            }
        }

        void refresh()

        const interval = window.setInterval(() => {

            if (
                document.visibilityState === 'visible'
            ) {
                void refresh()
            }

        }, 30000)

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

            window.clearInterval(interval)

            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange
            )

        }

    }, [
        userId,
        selectedHostel,
        bufferPercent,
        refreshKey,
        dashboardKey,
    ])

    const hostel = hostels.find(
        row => row.id === selectedHostel
    )

    const meal = dataReady
        ? analytics.find(
            row => row.meal_id === selectedMeal
        )
        : undefined

    const mealLabel =
        mealOptions.find(
            row => row.id === selectedMeal
        )?.label ?? 'Meal'

    const declarationCoverage =
        meal &&
        meal.total_students !== null &&
        Number(meal.total_students) > 0
            ? Math.min(
                100,
                Math.max(
                    0,
                    (
                        Number(meal.confirmed_students) +
                        Number(meal.skipping_students)
                    ) / Number(meal.total_students) * 100
                )
            )
            : null

    const stats = [

        {
            label: 'Meal Roster',
            value: meal?.total_students,
            Icon: Users,
            color: 'text-blue-600',
            bg: 'bg-blue-50',
        },

        {
            label: 'Confirmed Eating',
            value: meal?.confirmed_students,
            Icon: CheckCircle2,
            color: 'text-green-600',
            bg: 'bg-green-50',
        },

        {
            label: 'Skipping',
            value: meal?.skipping_students,
            Icon: XCircle,
            color: 'text-red-600',
            bg: 'bg-red-50',
        },

        {
            label: 'No Response',
            value: meal?.pending_students,
            Icon: Clock,
            color: 'text-amber-600',
            bg: 'bg-amber-50',
        },

    ]

    async function logout() {

        setLoggingOut(true)

        try {

            await signOut()

            navigate('/', {
                replace: true,
            })

        } catch (error) {

            console.error(error)

            alert('Unable to log out.')

        } finally {

            setLoggingOut(false)

        }
    }

    return (

        <div className="min-h-screen bg-background">

            {/* Header */}

            <header className="bg-white border-b border-gray-200">

                <div className="max-w-7xl mx-auto px-5 py-4 flex items-center justify-between gap-4">

                    <div className="flex items-center gap-3">

                        <Logo size="sm" />

                        <div>

                            <h1 className="font-bold text-lg">

                                Meal Check Admin

                            </h1>

                            <p className="text-xs text-gray-500">

                                Mess Management Portal

                            </p>

                        </div>

                    </div>

                    <div className="flex items-center gap-3">

                        <ThemeToggle />

                        <button
                            type="button"
                            aria-label={
                                unreadNotifications === null
                                    ? 'Open notifications'
                                    : `Open notifications (${unreadNotifications} unread)`
                            }
                            title="Notifications"
                            onClick={() => openWorkspace('notifications')}
                            className="relative p-2.5 rounded-xl border border-gray-200 hover:bg-green-50 text-primary"
                        >

                            <Bell size={21} />

                            {unreadNotifications !== null &&
                                unreadNotifications > 0 && (
                                <span className="absolute -top-2 -right-2 min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">

                                    {unreadNotifications > 99
                                        ? '99+'
                                        : unreadNotifications}

                                </span>
                            )}

                        </button>

                    <button
                        onClick={logout}
                        disabled={loggingOut}
                        className="flex items-center gap-2 text-gray-500 hover:text-red-500 cursor-pointer text-sm disabled:opacity-50"
                    >

                        <LogOut size={18} />

                        {loggingOut ? 'Signing out...' : 'Logout'}

                    </button>

                    </div>

                </div>

            </header>

            <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-6 grid grid-cols-1 lg:grid-cols-[235px_minmax(0,1fr)] gap-6">

                <aside className="lg:sticky lg:top-6 lg:self-start bg-white border border-gray-200 rounded-2xl p-3">

                    <p className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-gray-400">

                        Workspace

                    </p>

                    <nav
                        aria-label="Administrator workspace"
                        className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-1 gap-1"
                    >

                        {workspaces.map(item => (

                            <button
                                key={item.id}
                                type="button"
                                aria-current={workspace === item.id ? 'page' : undefined}
                                onClick={() => openWorkspace(item.id)}
                                className={`flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs lg:text-sm font-medium transition ${
                                    workspace === item.id
                                        ? 'bg-green-50 text-primary'
                                        : 'text-gray-600 hover:bg-gray-50'
                                }`}
                            >

                                <item.Icon
                                    size={19}
                                    className="shrink-0"
                                />

                                <span>{item.label}</span>

                            </button>

                        ))}

                    </nav>

                </aside>

                <main className="min-w-0 space-y-6">

                {/* Welcome */}

                <section className="flex flex-wrap items-center justify-between gap-4">

                    <div>

                        <p className="text-sm font-medium text-primary">

                            Administrator workspace

                        </p>

                        <h2 className="text-3xl font-bold mt-1">

                            {workspace === 'overview'
                                ? `Welcome, ${profile?.name || 'Administrator'}`
                                : workspaces.find(item => item.id === workspace)?.label}

                        </h2>

                        <p className="text-sm text-gray-500 mt-2">

                            {workspace === 'overview'
                                ? 'Monitor real meal demand and plan food preparation.'
                                : workspace === 'notifications'
                                    ? 'Notifications across your institution.'
                                    : 'Manage operations for your selected hostel.'}

                        </p>

                    </div>

                    <button
                        hidden={workspace !== 'overview' && workspace !== 'reports'}
                        disabled={refreshing || !selectedHostel}
                        onClick={() =>
                            setRefreshKey(previous => previous + 1)
                        }
                        className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold text-primary disabled:opacity-50"
                    >

                        <RefreshCw
                            size={18}
                            className={
                                refreshing
                                    ? 'animate-spin'
                                    : ''
                            }
                        />

                        Refresh Analytics

                    </button>

                </section>

                {/* Dedicated notifications workspace */}

                <div hidden={workspace !== 'notifications'}>

                    <NotificationCentre />

                </div>

                {/* Hostel selector */}

                <section
                    hidden={workspace === 'notifications'}
                    className="bg-white border border-gray-200 rounded-2xl p-5"
                >

                    <div className="flex items-center gap-3 mb-4">

                        <div className="bg-green-50 text-primary p-3 rounded-xl">

                            <Building2 size={22} />

                        </div>

                        <div>

                            <h3 className="font-bold">

                                Hostel Workspace

                            </h3>

                            <p className="text-xs text-gray-500 mt-1">

                                Select a hostel in your institution.

                            </p>

                        </div>

                    </div>

                    {hostelsLoading ? (

                        <p className="text-sm text-gray-500">

                            Loading hostels...

                        </p>

                    ) : hostelError ? (

                        <div role="alert" className="bg-red-50 text-red-600 rounded-xl p-4">

                            <p className="text-sm">{hostelError}</p>

                            <button
                                onClick={() =>
                                    setHostelRefreshKey(previous => previous + 1)
                                }
                                className="font-semibold text-sm mt-3"
                            >

                                Try Again

                            </button>

                        </div>

                    ) : hostels.length === 0 ? (

                        <p className="text-sm text-amber-700">

                            No active hostels are available.

                        </p>

                    ) : (

                        <select
                            aria-label="Select hostel"
                            value={selectedHostel}
                            onChange={event =>
                                setSelectedHostel(event.target.value)
                            }
                            className="w-full md:max-w-md border border-gray-200 bg-gray-50 rounded-xl px-4 py-3"
                        >

                            {hostels.map(row => (

                                <option
                                    key={row.id}
                                    value={row.id}
                                >

                                    {row.name} — {row.code}

                                </option>

                            ))}

                        </select>

                    )}

                    {hostel && (

                        <p className="text-xs text-gray-500 mt-3">

                            Capacity: {
                            hostel.capacity > 0
                                ? displayNumber(hostel.capacity)
                                : 'Not configured'
                        }

                        </p>

                    )}

                </section>

                {selectedHostel && (

                    <>

                        <div hidden={workspace !== 'reports'} className="space-y-6">

                        {/* Management reports */}

                        <HostelReports
                            key={`${userId}:${selectedHostel}`}
                            hostelId={selectedHostel}
                            hostelName={hostel?.name ?? 'Hostel'}
                            analytics={analytics}
                            dataReady={dataReady}
                            bufferPercent={bufferPercent}
                        />

                        <HostelParticipationReport
                            key={`participation:${userId}:${selectedHostel}`}
                            hostelId={selectedHostel}
                            hostelName={hostel?.name ?? 'Hostel'}
                        />

                        </div>

                        <div hidden={workspace !== 'overview'} className="space-y-6">

                        {/* Current student population */}

                        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">

                            {[

                                {
                                    label: 'Registered Students',
                                    value: studentStats?.total_students,
                                },

                                {
                                    label: 'Active Students',
                                    value: studentStats?.active_students,
                                },

                                {
                                    label: 'Inactive Students',
                                    value: studentStats?.inactive_students,
                                },

                            ].map(item => (

                                <div
                                    key={item.label}
                                    className="bg-white border border-gray-200 rounded-2xl p-5"
                                >

                                    <p className="text-sm text-gray-500">

                                        {item.label}

                                    </p>

                                    <p className="text-3xl font-bold mt-3">

                                        {dataReady
                                            ? displayNumber(item.value)
                                            : '—'}

                                    </p>

                                </div>

                            ))}

                        </section>

                        {/* Meal selector */}

                        <section className="bg-white border border-gray-200 rounded-2xl p-5">

                            <div className="flex items-center gap-2 mb-4">

                                <CalendarDays className="text-primary" size={22} />

                                <h3 className="font-bold text-lg">

                                    Today's Meal Demand

                                </h3>

                            </div>

                            <div className="grid grid-cols-3 gap-2 bg-gray-100 p-1 rounded-xl">

                                {mealOptions.map(option => (

                                    <button
                                        key={option.id}
                                        onClick={() =>
                                            setSelectedMeal(option.id)
                                        }
                                        className={`rounded-lg py-3 text-sm font-semibold transition ${
                                            selectedMeal === option.id
                                                ? 'bg-white text-primary shadow-sm'
                                                : 'text-gray-500'
                                        }`}
                                    >

                                        {option.label}

                                    </button>

                                ))}

                            </div>

                            {meal && (

                                <div className="flex items-center justify-between gap-3 mt-4">

                                    <p className="text-sm text-gray-500">

                                        {meal.meal_date}

                                    </p>

                                    <span className={`text-xs font-semibold capitalize rounded-full px-3 py-1 ${
                                        meal.phase === 'open'
                                            ? 'bg-green-50 text-green-700'
                                            : meal.phase === 'locked'
                                                ? 'bg-amber-50 text-amber-700'
                                                : 'bg-gray-100 text-gray-600'
                                    }`}>

                                        {meal.phase}

                                    </span>

                                </div>

                            )}

                        </section>

                        {loading ? (

                            <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">

                                <Loader2 className="w-9 h-9 text-primary animate-spin mx-auto" />

                                <p className="text-gray-500 text-sm mt-4">

                                    Calculating hostel meal analytics...

                                </p>

                            </div>

                        ) : error ? (

                            <div role="alert" className="bg-red-50 border border-red-100 rounded-2xl p-5 flex gap-3">

                                <AlertCircle className="text-red-600 shrink-0" />

                                <p className="text-sm text-red-600">

                                    {error}

                                </p>

                            </div>

                        ) : !meal ? (

                            <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center">

                                <CalendarDays className="text-gray-400 mx-auto" size={36} />

                                <p className="font-semibold mt-4">

                                    No {mealLabel.toLowerCase()} session available

                                </p>

                            </div>

                        ) : (

                            <>

                                {/* Real meal demand */}

                                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">

                                    {stats.map(item => (

                                        <div
                                            key={item.label}
                                            className="bg-white border border-gray-200 rounded-2xl p-5"
                                        >

                                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${item.bg} ${item.color}`}>

                                                <item.Icon size={22} />

                                            </div>

                                            <p className={`text-3xl font-bold mt-4 ${item.color}`}>

                                                {displayNumber(item.value)}

                                            </p>

                                            <p className="text-sm text-gray-500 mt-1">

                                                {item.label}

                                            </p>

                                        </div>

                                    ))}

                                </section>

                                {/* Late roster integrity warning */}

                                {meal.roster_status === 'late_unavailable' && (

                                    <div
                                        role="alert"
                                        className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800"
                                    >

                                        <p className="font-semibold">

                                            Meal roster unavailable

                                        </p>

                                        <p className="mt-2 leading-relaxed">

                                            This meal session was generated
                                            after its declaration deadline.
                                            Student eligibility cannot be
                                            reconstructed reliably.

                                            Digital declarations and QR
                                            attendance are unavailable.

                                        </p>

                                        <p className="mt-2">

                                            Contact hostel management to
                                            coordinate meal service manually.

                                        </p>

                                    </div>

                                )}

                                {/* Historical roster warning */}

                                {meal.total_students === null && (

                                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">

                                        This session has no complete historical roster.
                                        Total student counts and preparation
                                        recommendations are unavailable.
                                        Confirmed responses are still displayed.

                                    </div>

                                )}

                                {/* Food preparation */}

                                <section className="grid md:grid-cols-2 gap-4">

                                    <div className="bg-dark text-white rounded-2xl p-6">

                                        <div className="flex items-center gap-2 text-primary">

                                            <ChefHat size={23} />

                                            <p className="text-xs font-bold uppercase tracking-wider">

                                                Preparation Planning

                                            </p>

                                        </div>

                                        <p className="text-gray-400 text-sm mt-5">

                                            Recommended portions

                                        </p>

                                        <p className="text-5xl font-bold mt-2">

                                            {displayNumber(
                                                meal.recommended_portions
                                            )}

                                        </p>

                                        <p className="text-sm text-gray-400 mt-4">

                                            {meal.phase === 'closed'
                                                ? 'Meal service has ended. Live preparation recommendations are no longer available.'
                                                : meal.total_students === null
                                                    ? 'Preparation planning requires a complete meal roster.'
                                                    : 'Includes all confirmed and undecided students, plus an optional additional reserve capped at the meal roster.'}

                                        </p>

                                        {meal.phase !== 'closed' &&
                                            declarationCoverage !== null && (

                                            <div className="mt-5 bg-white/10 rounded-xl p-4">

                                                <div className="flex items-center justify-between gap-2 text-sm">

                                                    <span>Declaration coverage</span>

                                                    <span className="font-bold">
                                                        {declarationCoverage.toFixed(1)}%
                                                    </span>

                                                </div>

                                                <div className="h-2 bg-white/10 rounded-full overflow-hidden mt-3">

                                                    <div
                                                        className="h-full bg-primary rounded-full"
                                                        style={{
                                                            width: `${declarationCoverage}%`,
                                                        }}
                                                    />

                                                </div>

                                                {declarationCoverage < 75 && (

                                                    <p className="text-xs text-amber-300 mt-3 leading-relaxed">

                                                        Low response coverage.
                                                        Reserve capacity for undecided
                                                        students and confirm demand
                                                        with mess staff.

                                                    </p>

                                                )}

                                            </div>

                                        )}

                                        <label
                                            htmlFor="preparation-buffer"
                                            className="block text-sm mt-6"
                                        >

                                            Preparation buffer

                                        </label>

                                        <select
                                            id="preparation-buffer"
                                            disabled={
                                                meal.phase === 'closed' ||
                                                meal.total_students === null
                                            }
                                            value={bufferPercent}
                                            onChange={event =>
                                                setBufferPercent(
                                                    Number(event.target.value)
                                                )
                                            }
                                            className="w-full bg-white text-dark rounded-xl p-3 mt-2"
                                        >

                                            {[0, 5, 10, 15, 20, 30, 50, 100].map(value => (

                                                <option
                                                    key={value}
                                                    value={value}
                                                >

                                                    {value}%

                                                </option>

                                            ))}

                                        </select>

                                    </div>

                                    <div className="bg-green-50 border border-green-200 rounded-2xl p-6">

                                        <div className="flex items-center gap-2 text-green-700">

                                            <Leaf size={23} />

                                            <p className="text-xs font-bold uppercase tracking-wider">

                                                Sustainability Potential

                                            </p>

                                        </div>

                                        <p className="text-sm text-green-700 mt-5">

                                            Estimated avoidable portions

                                        </p>

                                        <p className="text-5xl font-bold text-green-700 mt-2">

                                            {displayNumber(
                                                meal.potential_portions_saved
                                            )}

                                        </p>

                                        <p className="text-sm text-green-700 mt-4">

                                            Estimated difference between
                                            preparing for the entire meal roster
                                            and the recommended quantity.

                                        </p>

                                        <p className="text-xs text-green-600 mt-5">

                                            Planning estimate only, not verified savings.
                                            Actual discarded food is recorded
                                            separately in Food Waste Management.

                                        </p>

                                    </div>

                                </section>

                                {/* Attendance analytics */}

                                <section className="bg-white border border-gray-200 rounded-2xl p-5">

                                    <h3 className="font-bold text-xl">

                                        Attendance Analytics

                                    </h3>

                                    <p className="text-sm text-gray-500 mt-2">

                                        {mealLabel} attendance records

                                    </p>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">

                                        {[

                                            {
                                                label: 'Checked In',
                                                value: meal.checked_in_students,
                                                Icon: UserCheck,
                                                color: 'text-green-600',
                                            },

                                            {
                                                label: 'Awaiting Check-In',
                                                value: meal.awaiting_checkin,
                                                Icon: Clock,
                                                color: 'text-amber-600',
                                            },

                                            {
                                                label: 'No Shows',
                                                value: meal.no_show_students,
                                                Icon: UserX,
                                                color: 'text-red-600',
                                            },

                                        ].map(item => (

                                            <div
                                                key={item.label}
                                                className="border border-gray-200 rounded-xl p-4"
                                            >

                                                <item.Icon
                                                    className={item.color}
                                                    size={22}
                                                />

                                                <p className={`font-bold text-3xl mt-3 ${item.color}`}>

                                                    {displayNumber(item.value)}

                                                </p>

                                                <p className="text-sm text-gray-500 mt-1">

                                                    {item.label}

                                                </p>

                                            </div>

                                        ))}

                                    </div>

                                    <div className="flex items-center justify-between gap-3 mt-5 bg-gray-50 rounded-xl p-4">

                                        <p className="text-sm text-gray-600">

                                            Recorded attendance rate

                                        </p>

                                        <p className="font-bold text-lg text-primary">

                                            {meal.attendance_rate === null
                                                ? '—'
                                                : `${Number(meal.attendance_rate).toFixed(1)}%`}

                                        </p>

                                    </div>

                                </section>

                            </>

                        )}

                        {/* Real feedback summary */}

                        {dataReady && feedback && (

                            <section className="bg-white border border-gray-200 rounded-2xl p-6">

                                <div className="flex items-center justify-between gap-4">

                                    <div>

                                        <h3 className="font-bold text-xl">

                                            Student Feedback

                                        </h3>

                                        <p className="text-sm text-gray-500 mt-1">

                                            Last 7 days · Selected hostel

                                        </p>

                                    </div>

                                    <Star
                                        size={28}
                                        className="text-amber-500"
                                    />

                                </div>

                                <div className="grid grid-cols-2 gap-4 mt-5">

                                    <div className="bg-gray-50 rounded-xl p-4">

                                        <p className="text-sm text-gray-500">

                                            Average Rating

                                        </p>

                                        <p className="text-3xl font-bold mt-2">

                                            {feedback.average_rating === null
                                                ? '—'
                                                : Number(feedback.average_rating).toFixed(1)}

                                        </p>

                                    </div>

                                    <div className="bg-gray-50 rounded-xl p-4">

                                        <p className="text-sm text-gray-500">

                                            Total Reviews

                                        </p>

                                        <p className="text-3xl font-bold mt-2">

                                            {displayNumber(feedback.total_reviews)}

                                        </p>

                                    </div>

                                </div>

                                <div className="space-y-3 mt-6">

                                    {[5, 4, 3, 2, 1].map(rating => {

                                        const counts = [
                                            feedback.one_star,
                                            feedback.two_star,
                                            feedback.three_star,
                                            feedback.four_star,
                                            feedback.five_star,
                                        ]

                                        const count =
                                            Number(counts[rating - 1])

                                        const total =
                                            Number(feedback.total_reviews)

                                        const percentage =
                                            total > 0
                                                ? count / total * 100
                                                : 0

                                        return (

                                            <div
                                                key={rating}
                                                className="flex items-center gap-3"
                                            >

                                                <span className="text-sm text-gray-600 w-10 shrink-0">

                                                    {rating} ★

                                                </span>

                                                <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">

                                                    <div
                                                        className="bg-amber-400 h-full rounded-full"
                                                        style={{
                                                            width: `${percentage}%`,
                                                        }}
                                                    />

                                                </div>

                                                <span className="text-xs text-gray-500 w-8 text-right">

                                                    {displayNumber(count)}

                                                </span>

                                            </div>

                                        )
                                    })}

                                </div>

                            </section>

                        )}

                        </div>

                    </>

                )}

                
                <div hidden={workspace !== 'meals'}>
{selectedHostel && (
                    <HostelMealManagement
                        key={selectedHostel}
                        hostelId={selectedHostel}
                        onUpdated={() =>
                            setRefreshKey(previous => previous + 1)
                        }
                    />
                )}
                </div>


                <div hidden={workspace !== 'students'}>
{selectedHostel && (
                    <StudentManagement
                        key={selectedHostel}
                        hostelId={selectedHostel}
                        onUpdated={() =>
                            setRefreshKey(previous => previous + 1)
                        }
                    />
                )}
                </div>


                <div hidden={workspace !== 'menus'}>
{selectedHostel && (
                    <HostelMenuManagement
                        key={selectedHostel}
                        hostelId={selectedHostel}
                    />
                )}
                </div>


                {workspace === 'attendance' && selectedHostel && (
                    <HostelQRAttendance
                        key={selectedHostel}
                        hostelId={selectedHostel}
                    />
                )}

<div hidden={workspace !== 'sustainability'}>
{selectedHostel && (
                    <HostelWasteManagement
                        key={selectedHostel}
                        hostelId={selectedHostel}
                    />
                )}
                </div>

                <footer className="text-center text-xs text-gray-400 py-6">

                    MealCheck · Institution Meal Management

                    <br />

                    Smart Hostel Meal & Food Waste Management

                </footer>

            </main>

            </div>

        </div>

    )
}