import {
    Bell,
    QrCode,
    Leaf,
    CalendarDays,
    LogOut,
    CheckCircle2,
    XCircle,
    Clock,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { meals, student } from '../../data/meals'
import { useMeals } from '../../context/MealContext'
import MealCard from '../../components/MealCard'
import Logo from '../../components/Logo'
import { useAuth } from '../../context/AuthContext'
export default function StudentDashboard() {
    const navigate = useNavigate()
    const { responses } = useMeals()
    const { logout: signOut } = useAuth()

    const eating = responses.filter(
        r => r.status === 'eating'
    ).length

    const skipping = responses.filter(
        r => r.status === 'skipping'
    ).length

    const pending = responses.filter(
        r => r.status === 'pending'
    ).length

    async function logout() {
        try {
            await signOut()
            navigate('/', { replace: true })
        } catch (error) {
            console.error(error)
            alert('Unable to log out. Please try again.')
        }
    }

    return (
        <div className="min-h-screen bg-background">

            <header className="bg-white border-b
            border-gray-200 sticky top-0 z-20">

                <div className="max-w-5xl mx-auto px-5 py-4
                flex items-center justify-between">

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
                            onClick={() => navigate('/student/notifications')}
                            aria-label="Notifications"
                            className="relative text-gray-500
    hover:text-primary cursor-pointer"
                        >
                            <Bell size={21} />

                            {pending > 0 && (
                                <span className="absolute -top-1 -right-1
                                 w-2.5 h-2.5 bg-red-500 rounded-full
                                border border-white" />
                            )}
                        </button>

                        <button
                            onClick={logout}
                            aria-label="Sign out"
                            className="text-gray-500
                            hover:text-red-500 cursor-pointer"
                        >
                            <LogOut size={21} />
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-5xl mx-auto
            px-5 py-7 space-y-6">

                <section className="flex items-center
                justify-between">

                    <div>
                        <p className="text-sm text-gray-500">
                            {student.block} · Room {student.room}
                        </p>

                        <h2 className="text-2xl md:text-3xl
                        font-bold mt-1">
                            Hello, {student.name}!
                        </h2>

                        <p className="text-sm text-gray-500 mt-1">
                            Let's make every meal count.
                        </p>
                    </div>

                    <div className="w-12 h-12 rounded-full
                    bg-green-100 text-green-700
                    flex items-center justify-center font-bold">
                        DL
                    </div>

                </section>

                <section className="bg-primary text-white
                rounded-2xl p-5 md:p-6">

                    <div className="flex items-center gap-2 mb-3">
                        <Leaf size={20} />

                        <span className="text-xs font-semibold
                        tracking-wider uppercase">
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
                    ].map(({ label, count, color, Icon }) => (
                        <div
                            key={label}
                            className="bg-white border
                            border-gray-200 rounded-2xl p-4"
                        >
                            <Icon size={19} className={color} />

                            <p className={`text-2xl font-bold mt-2 ${color}`}>
                                {count}
                            </p>

                            <p className="text-xs text-gray-500">
                                {label}
                            </p>
                        </div>
                    ))}

                </section>

                <button
                    onClick={() => navigate('/student/check-in')}
                    className="w-full text-left bg-dark text-white
                    rounded-2xl p-5 flex items-center justify-between
                    cursor-pointer hover:opacity-95 transition"
                >

                    <div>
                        <p className="text-primary text-xs
                        font-bold uppercase tracking-wider">
                            Fast Verification
                        </p>

                        <h3 className="font-semibold mt-1">
                            Mess Hall Check-In
                        </h3>

                        <p className="text-xs text-gray-400 mt-1">
                            Attendance verification
                        </p>
                    </div>

                    <div className="bg-white text-dark
                    rounded-xl p-3">
                        <QrCode size={27} />
                    </div>

               </button>

                <section>

                    <div className="flex items-center
                    gap-2 mb-4">
                        <CalendarDays
                            size={21}
                            className="text-primary"
                        />

                        <h2 className="text-xl font-bold">
                            Today's Meal Schedule
                        </h2>
                    </div>

                    <div className="grid grid-cols-1
                    md:grid-cols-2 lg:grid-cols-3 gap-4">

                        {meals.map(meal => (
                            <MealCard key={meal.id} meal={meal} />
                        ))}

                    </div>

                </section>

                <footer className="text-center text-xs
                text-gray-400 py-5">
                    Meal Check · Every Meal Matters
                </footer>

            </main>
        </div>
    )
}