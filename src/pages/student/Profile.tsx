import {
    ArrowLeft,
    UserRound,
    Building2,
    GraduationCap,
    LogOut,
    Leaf,
    CheckCircle2,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'
import { student } from '../../data/meals'
import { useMeals } from '../../context/MealContext'

import { useAuth } from '../../context/AuthContext'

export default function Profile() {
    const navigate = useNavigate()
    const { responses } = useMeals()

    const { logout: signOut } = useAuth()

    const skipped = responses.filter(
        r => r.status === 'skipping'
    ).length

    const attended = responses.filter(
        r => r.checkedIn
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
        <div className="min-h-screen bg-background p-5">

            <main className="max-w-lg mx-auto space-y-5">

                <button
                    onClick={() => navigate('/student')}
                    className="flex items-center gap-2
                    text-gray-500 cursor-pointer"
                >
                    <ArrowLeft size={20} />
                    Back to Schedule
                </button>

                <h1 className="text-2xl font-bold">
                    Student Profile
                </h1>

                <div className="bg-white border border-gray-200
                rounded-2xl p-6 flex items-center gap-4">

                    <div className="w-16 h-16 rounded-full
                    bg-green-100 text-primary flex
                    items-center justify-center">
                        <UserRound size={32} />
                    </div>

                    <div>
                        <h2 className="text-xl font-bold">
                            {student.name}
                        </h2>

                        <p className="text-sm text-gray-500">
                            {student.id}
                        </p>

                        <p className="text-xs text-gray-400 mt-1">
                            {student.block} · Room {student.room}
                        </p>
                    </div>

                </div>

                <div className="grid grid-cols-2 gap-4">

                    <div className="bg-white border border-gray-200
                    rounded-2xl p-5">

                        <Leaf className="text-primary" />

                        <p className="text-3xl font-bold
                        text-primary mt-3">
                            {skipped}
                        </p>

                        <p className="text-xs text-gray-500">
                            Meals Declared Skipped
                        </p>
                    </div>

                    <div className="bg-white border border-gray-200
                    rounded-2xl p-5">

                        <CheckCircle2 className="text-blue-500" />

                        <p className="text-3xl font-bold
                        text-blue-500 mt-3">
                            {attended}
                        </p>

                        <p className="text-xs text-gray-500">
                            Meals Attended
                        </p>
                    </div>

                </div>

                <div className="bg-white border border-gray-200
                rounded-2xl p-5 space-y-5">

                    <h3 className="font-bold">
                        Hostel Information
                    </h3>

                    <div className="flex items-center gap-3">
                        <GraduationCap className="text-gray-400" />

                        <div>
                            <p className="text-xs text-gray-500">
                                Institution
                            </p>

                            <p className="font-medium">
                                Sir M. Visvesvaraya Institute of Technology
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <Building2 className="text-gray-400" />

                        <div>
                            <p className="text-xs text-gray-500">
                                Hostel
                            </p>

                            <p className="font-medium">
                                {student.block} · Room {student.room}
                            </p>
                        </div>
                    </div>

                </div>

                <button
                    onClick={logout}
                    className="w-full flex items-center
                    justify-center gap-2 border border-red-300
                    text-red-600 rounded-xl py-3
                    hover:bg-red-50 cursor-pointer"
                >
                    <LogOut size={18} />
                    Sign Out of Portal
                </button>

                <p className="text-center text-xs text-gray-400">
                    Meal Check · Prototype v1.0
                </p>

            </main>
        </div>
    )
}