
import { useState } from 'react'

import {
    Users,
    CheckCircle2,
    XCircle,
    Clock,
    ChefHat,
    Leaf,
    LogOut,
    RotateCcw,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { useMeals } from '../../context/MealContext'
import { useAuth } from '../../context/AuthContext'
import { meals } from '../../data/meals'

import Logo from '../../components/Logo'
import AdminAnalytics from '../../components/AdminAnalytics'
import MealControls from '../../components/MealControls'
import MealScheduleSettings from '../../components/MealScheduleSettings'

const demoCounts: Record<
    string,
    {
        eating: number
        skipping: number
        pending: number
    }
> = {
    breakfast: {
        eating: 139,
        skipping: 40,
        pending: 20,
    },
    lunch: {
        eating: 149,
        skipping: 30,
        pending: 20,
    },
    dinner: {
        eating: 129,
        skipping: 50,
        pending: 20,
    },
}

export default function AdminDashboard() {
    const navigate = useNavigate()

    const {
        logout: signOut,
    } = useAuth()

    const {
        getMealStatus,
        resetResponses,
        ready,
    } = useMeals()

    const [selectedMeal, setSelectedMeal] =
        useState('breakfast')

    const [loggingOut, setLoggingOut] =
        useState(false)

    const meal = meals.find(
        m => m.id === selectedMeal
    )!

    const status = getMealStatus(selectedMeal)
    const base = demoCounts[selectedMeal]

    const total = 200

    const eating =
        base.eating + Number(status === 'eating')

    const skipping =
        base.skipping + Number(status === 'skipping')

    const pending =
        base.pending + Number(status === 'pending')

    const buffer = Math.min(10, pending)

    const recommended = eating + buffer

    const avoided = total - recommended

    const reduction =
        ((avoided / total) * 100).toFixed(1)

    async function logout() {
        setLoggingOut(true)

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

        } finally {
            setLoggingOut(false)
        }
    }

    const stats = [
        {
            label: 'Total Students',
            value: total,
            Icon: Users,
            color: 'text-blue-600',
            bg: 'bg-blue-50',
        },
        {
            label: 'Confirmed Eating',
            value: eating,
            Icon: CheckCircle2,
            color: 'text-green-600',
            bg: 'bg-green-50',
        },
        {
            label: 'Skipping',
            value: skipping,
            Icon: XCircle,
            color: 'text-red-600',
            bg: 'bg-red-50',
        },
        {
            label: 'No Response',
            value: pending,
            Icon: Clock,
            color: 'text-amber-600',
            bg: 'bg-amber-50',
        },
    ]

    return (
        <div className="min-h-screen bg-background">

            {/* Header */}

            <header className="bg-white border-b border-gray-200">

                <div className="max-w-7xl mx-auto px-5 py-4
                flex items-center justify-between">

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

                    <button
                        onClick={logout}
                        disabled={loggingOut}
                        className="flex items-center gap-2
                        text-gray-500 hover:text-red-500
                        cursor-pointer text-sm
                        disabled:opacity-50"
                    >
                        <LogOut size={18} />

                        {loggingOut
                            ? 'Logging out...'
                            : 'Logout'}
                    </button>

                </div>

            </header>

            {/* Main Content */}

            <main className="max-w-7xl mx-auto px-5 py-8 space-y-6">

                <div>
                    <h2 className="text-3xl font-bold">
                        Mess Overview
                    </h2>

                    <p className="text-gray-500 mt-2">
                        Monitor meal demand and optimize
                        food preparation.
                    </p>
                </div>

                {/* Prototype Notice */}

                <div className="bg-amber-50 border border-amber-200
                text-amber-800 rounded-xl p-3 text-sm">

                    Prototype mode: 199 simulated students
                    and one interactive demo student.

                </div>

                {!ready && (
                    <div className="bg-gray-100 rounded-xl
                    p-3 text-sm text-gray-600">

                        Synchronizing meal data.
                        Statistics may be temporarily outdated.

                    </div>
                )}

                {/* Meal Selection */}

                <div className="flex flex-wrap gap-3">

                    {meals.map(item => (
                        <button
                            key={item.id}
                            onClick={() =>
                                setSelectedMeal(item.id)
                            }
                            className={`px-5 py-3 rounded-xl
                            font-medium cursor-pointer transition ${
                                selectedMeal === item.id
                                    ? 'bg-primary text-white'
                                    : 'bg-white border border-gray-200'
                            }`}
                        >
                            {item.type}
                        </button>
                    ))}

                </div>

                {/* Statistics */}

                <section className="grid grid-cols-2
                lg:grid-cols-4 gap-4">

                    {stats.map(
                        ({ label, value, Icon, color, bg }) => (

                            <div
                                key={label}
                                className="bg-white rounded-2xl
                                border border-gray-200 p-5"
                            >
                                <div className={`${bg} ${color}
                                w-11 h-11 rounded-xl flex
                                items-center justify-center`}>

                                    <Icon size={22} />

                                </div>

                                <p className="text-3xl font-bold mt-4">
                                    {value}
                                </p>

                                <p className="text-sm text-gray-500 mt-1">
                                    {label}
                                </p>

                            </div>
                        )
                    )}

                </section>

                {/* Preparation Recommendations */}

                <section className="grid md:grid-cols-2 gap-5">

                    <div className="bg-primary text-white
                    rounded-2xl p-6">

                        <ChefHat size={30} />

                        <p className="mt-4 text-sm text-white/85">
                            Recommended Preparation
                        </p>

                        <h2 className="text-5xl font-bold mt-2">
                            {recommended}
                        </h2>

                        <p className="mt-2">
                            Meal portions
                        </p>

                        <div className="mt-5 pt-4 border-t
                        border-white/30 text-sm">

                            {eating} confirmed + {buffer} buffer meals

                        </div>

                    </div>

                    <div className="bg-white rounded-2xl
                    border border-gray-200 p-6">

                        <Leaf
                            size={30}
                            className="text-primary"
                        />

                        <p className="mt-4 text-sm text-gray-500">
                            Potential Preparation Reduction
                        </p>

                        <h2 className="text-5xl font-bold
                        text-primary mt-2">

                            {reduction}%

                        </h2>

                        <p className="text-gray-500 mt-2">
                            {avoided} fewer portions prepared
                        </p>

                        <p className="text-xs text-gray-400 mt-5">
                            Compared with preparing meals for all
                            200 registered and simulated students.
                        </p>

                    </div>

                </section>

                {/* Meal Demand Distribution */}

                <section className="bg-white rounded-2xl
                border border-gray-200 p-6">

                    <h3 className="font-bold text-lg mb-1">
                        Meal Demand Distribution
                    </h3>

                    <p className="text-sm text-gray-500 mb-6">
                        {meal.type} · {meal.name}
                    </p>

                    <div className="flex h-5 rounded-full overflow-hidden">

                        <div
                            className="bg-primary transition-all"
                            style={{
                                width: `${eating / total * 100}%`,
                            }}
                        />

                        <div
                            className="bg-red-500 transition-all"
                            style={{
                                width: `${skipping / total * 100}%`,
                            }}
                        />

                        <div
                            className="bg-amber-400 transition-all"
                            style={{
                                width: `${pending / total * 100}%`,
                            }}
                        />

                    </div>

                    <div className="flex flex-wrap gap-5 mt-5 text-sm">

                        <span className="text-green-600">
                            ● Eating: {eating}
                        </span>

                        <span className="text-red-500">
                            ● Skipping: {skipping}
                        </span>

                        <span className="text-amber-600">
                            ● Pending: {pending}
                        </span>

                    </div>

                </section>

                {/* Demo Student Response */}

                <section className="bg-white rounded-2xl
                border border-gray-200 p-6">

                    <h3 className="font-bold text-lg mb-4">
                        Demo Student Response
                    </h3>

                    <div className="flex flex-wrap items-center
                    justify-between gap-4">

                        <div>

                            <p className="font-semibold">
                                Devon Lane
                            </p>

                            <p className="text-sm text-gray-500">
                                MC-2024-098 · Block A · Room 204
                            </p>

                        </div>

                        <span className={`capitalize px-4 py-2
                        rounded-full text-sm font-semibold ${
                            status === 'eating'
                                ? 'bg-green-50 text-green-700'
                                : status === 'skipping'
                                    ? 'bg-red-50 text-red-600'
                                    : 'bg-amber-50 text-amber-700'
                        }`}>

                            {status}

                        </span>

                    </div>

                </section>

                {/* Reset Demo */}

                <button
                    onClick={resetResponses}
                    disabled={!ready}
                    className="flex items-center gap-2
                    text-gray-500 hover:text-red-500
                    cursor-pointer text-sm
                    disabled:opacity-40"
                >
                    <RotateCcw size={16} />
                    Reset Demo Data
                </button>

                {/* Meal Schedule Management */}

                <MealScheduleSettings />

                {/* Manual Service Controls */}

                <MealControls />

                {/* Attendance and Feedback Analytics */}

                <AdminAnalytics />

            </main>

        </div>
    )
}
