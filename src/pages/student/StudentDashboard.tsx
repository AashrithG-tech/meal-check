import {
    Bell,
    QrCode,
    Leaf,
    CalendarDays,
    LogOut,
    CheckCircle2,
    XCircle,
    Clock,
    Loader2,
    CalendarX,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import { meals } from '../../data/meals'
import { useMeals } from '../../context/MealContext'
import { useAuth } from '../../context/AuthContext'

import MealCard from '../../components/MealCard'
import Logo from '../../components/Logo'

export default function StudentDashboard() {

    const navigate = useNavigate()

    const {
        responses,
        schedules,
        ready,
    } = useMeals()

    const {
        profile,
        logout: signOut,
    } = useAuth()

    // Real authenticated student details.

    const studentName =
        profile?.name?.trim() || 'Student'

    const room = profile?.room
    const block = profile?.block

    const initials = studentName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0].toUpperCase())
        .join('')

    const locationText = [
        block
            ? /^block\b/i.test(block)
                ? block
                : `Block ${block}`
            : null,

        room
            ? /^room\b/i.test(room)
                ? room
                : `Room ${room}`
            : null,

    ].filter(Boolean).join(' · ')

    // Actual student meal counts.

    const eating = responses.filter(
        response => response.status === 'eating'
    ).length

    const skipping = responses.filter(
        response => response.status === 'skipping'
    ).length

    const pending = responses.filter(
        response => response.status === 'pending'
    ).length

    const availableMeals = meals.filter(
        meal =>
            Boolean(schedules[meal.id]) &&
            responses.some(
                response => response.mealId === meal.id
            )
    )

    async function logout() {

        try {

            await signOut()

            navigate('/', {
                replace: true,
            })

        } catch (error) {

            console.error(error)

            alert(
                'Unable to log out. Please try again.'
            )

        }
    }

    return (

        <div className="min-h-screen bg-background">

            {/* Student portal header */}

            <header className="bg-white border-b border-gray-200 sticky top-0 z-20">

                <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">

                    <div className="flex items-center gap-3">

                        <Logo size="sm" />

                        <div>

                            <h1 className="font-bold text-lg">
                                Meal Check
                            </h1>

                            <p className="text-xs text-gray-500">
                                Student Portal
                            </p>

                        </div>

                    </div>

                    <div className="flex items-center gap-4">

                        <button
                            onClick={() =>
                                navigate('/student/notifications')
                            }
                            aria-label="Notifications"
                            className="relative text-gray-500 hover:text-primary cursor-pointer"
                        >

                            <Bell size={21} />

                            {ready && pending > 0 && (

                                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full border border-white" />

                            )}

                        </button>

                        <button
                            onClick={logout}
                            aria-label="Sign out"
                            className="text-gray-500 hover:text-red-500 cursor-pointer"
                        >

                            <LogOut size={21} />

                        </button>

                    </div>

                </div>

            </header>

            <main className="max-w-5xl mx-auto px-5 py-7 space-y-6">

                {/* Real student identity */}

                <section className="flex items-center justify-between gap-4">

                    <div>

                        <p className="text-sm text-gray-500">

                            {locationText ||
                                'Hostel resident'}

                        </p>

                        <h2 className="text-2xl md:text-3xl font-bold mt-1">

                            Hello, {studentName}!

                        </h2>

                        <p className="text-sm text-gray-500 mt-1">

                            Let's make every meal count.

                        </p>

                    </div>

                    <div className="w-12 h-12 shrink-0 rounded-full bg-green-100 text-green-700 flex items-center justify-center font-bold">

                        {initials}

                    </div>

                </section>

                {/* Sustainability banner */}

                <section className="bg-primary text-white rounded-2xl p-5 md:p-6">

                    <div className="flex items-center gap-2 mb-3">

                        <Leaf size={20} />

                        <span className="text-xs font-semibold tracking-wider uppercase">

                            Sustainable Dining

                        </span>

                    </div>

                    <h2 className="text-xl md:text-2xl font-bold">

                        Small choices. Big impact.

                    </h2>

                    <p className="text-sm text-white/85 mt-2">

                        Declare your meals in advance and help
                        your hostel reduce unnecessary food waste.

                    </p>

                </section>

                {/* Meal declaration summary */}

                <section className="grid grid-cols-3 gap-3">

                    {[

                        {
                            label: 'Eating',
                            count: eating,
                            color: 'text-green-600',
                            Icon: CheckCircle2,
                        },

                        {
                            label: 'Skipping',
                            count: skipping,
                            color: 'text-red-500',
                            Icon: XCircle,
                        },

                        {
                            label: 'Pending',
                            count: pending,
                            color: 'text-amber-500',
                            Icon: Clock,
                        },

                    ].map(({
                               label,
                               count,
                               color,
                               Icon,
                           }) => (

                        <div
                            key={label}
                            className="bg-white border border-gray-200 rounded-2xl p-4"
                        >

                            <Icon
                                size={19}
                                className={color}
                            />

                            <p className={`text-2xl font-bold mt-2 ${color}`}>

                                {ready ? count : '—'}

                            </p>

                            <p className="text-xs text-gray-500">

                                {label}

                            </p>

                        </div>

                    ))}

                </section>

                {/* Attendance entry point */}

                <button
                    onClick={() =>
                        navigate('/student/check-in')
                    }
                    disabled={!ready}
                    className="w-full text-left bg-dark text-white rounded-2xl p-5 flex items-center justify-between cursor-pointer hover:opacity-95 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >

                    <div>

                        <p className="text-primary text-xs font-bold uppercase tracking-wider">

                            Meal Attendance

                        </p>

                        <h3 className="font-semibold mt-1">

                            Mess Hall Check-In

                        </h3>

                        <p className="text-xs text-gray-400 mt-1">

                            Record your meal attendance

                        </p>

                    </div>

                    <div className="bg-white text-dark rounded-xl p-3">

                        <QrCode size={27} />

                    </div>

                </button>

                {/* Server-controlled daily meal schedule */}

                <section>

                    <div className="flex items-center gap-2 mb-4">

                        <CalendarDays
                            size={21}
                            className="text-primary"
                        />

                        <h2 className="text-xl font-bold">

                            Today's Meal Schedule

                        </h2>

                    </div>

                    {!ready ? (

                        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">

                            <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />

                            <p className="font-medium text-gray-700">

                                Synchronizing your meals

                            </p>

                            <p className="text-sm text-gray-500 mt-2">

                                Fetching the latest meal schedule
                                from your hostel.

                            </p>

                        </div>

                    ) : availableMeals.length === 0 ? (

                        <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center">

                            <CalendarX className="w-10 h-10 text-gray-400 mx-auto mb-3" />

                            <h3 className="font-semibold text-gray-700">

                                No eligible meals available

                            </h3>

                            <p className="text-sm text-gray-500 mt-2">

                                You may have been registered after
                                today's meal roster was created,
                                or your hostel may not have any
                                scheduled meals.

                            </p>

                            <p className="text-sm text-gray-500 mt-2">

                                Contact your hostel administrator
                                if you need assistance.

                            </p>

                        </div>

                    ) : (

                        <>

                            <p className="text-xs text-gray-500 mb-4">

                                Meal timings and availability are
                                synchronized with your hostel.
                                Menu descriptions are currently
                                illustrative.

                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">

                                {availableMeals.map(meal => (

                                    <MealCard
                                        key={meal.id}
                                        meal={meal}
                                    />

                                ))}

                            </div>

                        </>

                    )}

                </section>

                <footer className="text-center text-xs text-gray-400 py-5">

                    Meal Check · Every Meal Matters

                </footer>

            </main>

        </div>

    )
}