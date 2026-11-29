import { useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, EyeOff, GraduationCap, ChefHat } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'

export default function Login() {
    const navigate = useNavigate()

    const [role, setRole] = useState<'student' | 'admin'>('student')
    const [identifier, setIdentifier] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState('')

    function handleLogin(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setError('')

        const validStudent =
            identifier.trim().toUpperCase() === 'MC-2024-098' &&
            password === 'student123'

        const validAdmin =
            identifier.trim().toLowerCase() === 'admin' &&
            password === 'admin123'

        if (
            (role === 'student' && validStudent) ||
            (role === 'admin' && validAdmin)
        ) {
            sessionStorage.setItem('mealcheck-role', role)

            navigate(
                role === 'student'
                    ? '/student'
                    : '/admin'
            )
        } else {
            setError('Invalid credentials. Please try again.')
        }
    }

    return (
        <div className="min-h-screen bg-background flex
        items-center justify-center p-5">

            <div className="w-full max-w-md bg-white
            rounded-3xl border border-gray-100
            shadow-sm p-8">

                <div className="flex flex-col items-center
                text-center mb-8">

                    <Logo size="lg" />

                    <h1 className="text-2xl font-bold mt-5">
                        {role === 'student'
                            ? 'Student Login'
                            : 'Admin Login'}
                    </h1>

                    <p className="text-sm text-gray-500 mt-2">
                        Welcome to Meal Check.
                        Smarter dining, less waste.
                    </p>
                </div>

                <div className="grid grid-cols-2 gap-2
                bg-gray-100 rounded-xl p-1 mb-7">

                    <button
                        type="button"
                        onClick={() => {
                            setRole('student')
                            setIdentifier('')
                            setPassword('')
                            setError('')
                        }}
                        className={`flex items-center justify-center
                        gap-2 py-3 rounded-lg text-sm font-medium
                        cursor-pointer ${
                            role === 'student'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-gray-500'
                        }`}
                    >
                        <GraduationCap size={18} />
                        Student
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setRole('admin')
                            setIdentifier('')
                            setPassword('')
                            setError('')
                        }}
                        className={`flex items-center justify-center
                        gap-2 py-3 rounded-lg text-sm font-medium
                        cursor-pointer ${
                            role === 'admin'
                                ? 'bg-white text-primary shadow-sm'
                                : 'text-gray-500'
                        }`}
                    >
                        <ChefHat size={18} />
                        Mess Admin
                    </button>
                </div>

                <form onSubmit={handleLogin} className="space-y-5">

                    <div>
                        <label className="text-xs font-semibold
                        text-gray-500 uppercase">
                            {role === 'student'
                                ? 'Roll Number / ID'
                                : 'Admin Username'}
                        </label>

                        <input
                            type="text"
                            required
                            value={identifier}
                            onChange={e => setIdentifier(e.target.value)}
                            placeholder={
                                role === 'student'
                                    ? 'MC-2024-098'
                                    : 'admin'
                            }
                            className="w-full mt-2 px-4 py-3
                            bg-gray-50 border border-gray-200
                            rounded-xl outline-none
                            focus:border-primary"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-semibold
                        text-gray-500 uppercase">
                            Password
                        </label>

                        <div className="relative mt-2">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                placeholder="Enter your password"
                                className="w-full px-4 py-3 pr-12
                                bg-gray-50 border border-gray-200
                                rounded-xl outline-none
                                focus:border-primary"
                            />

                            <button
                                type="button"
                                aria-label={showPassword
                                    ? 'Hide password'
                                    : 'Show password'}
                                onClick={() =>
                                    setShowPassword(!showPassword)
                                }
                                className="absolute right-4 top-1/2
                                -translate-y-1/2 text-gray-400
                                cursor-pointer"
                            >
                                {showPassword
                                    ? <EyeOff size={18} />
                                    : <Eye size={18} />}
                            </button>
                        </div>
                    </div>

                    {error && (
                        <p className="text-sm text-red-600
                        bg-red-50 p-3 rounded-lg">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        className="w-full bg-primary text-white
                        font-semibold py-3 rounded-xl
                        hover:opacity-90 transition cursor-pointer"
                    >
                        Sign In
                    </button>

                </form>

                <div className="mt-6 p-4 rounded-xl
                bg-green-50 text-xs text-green-800">
                    <p className="font-semibold mb-2">
                        Prototype Demo Credentials
                    </p>
                    <p>
                        ID: {role === 'student'
                        ? 'MC-2024-098'
                        : 'admin'}
                    </p>
                    <p>
                        Password: {role === 'student'
                        ? 'student123'
                        : 'admin123'}
                    </p>
                </div>

                <p className="text-center text-xs
                text-gray-400 mt-6">
                    Meal Check © 2026
                    <br />
                    Sustainable Hostel Dining
                </p>

            </div>
        </div>
    )
}