import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
} from 'react-router-dom'

import type { ReactNode } from 'react'

import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import StudentDashboard from './pages/student/StudentDashboard'
import AdminDashboard from './pages/admin/AdminDashboard'
import CheckIn from './pages/student/CheckIn'
import Feedback from './pages/student/Feedback'
import MealHistory from './pages/student/MealHistory'
import Profile from './pages/student/Profile'
import Notifications from './pages/student/Notifications'

import StudentLayout from './layouts/StudentLayout'
import { MealProvider } from './context/MealContext'
import { AuthProvider, useAuth } from './context/AuthContext'

function ProtectedRoute({
                            children,
                            role,
                        }: {
    children: ReactNode
    role: 'student' | 'admin'
}) {

    const { user, profile, loading } = useAuth()

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center">

                    <div className="w-10 h-10 border-4 border-gray-200 border-t-primary rounded-full animate-spin mx-auto mb-4" />

                    <p className="text-gray-500 text-sm">
                        Loading MealCheck...
                    </p>

                </div>
            </div>
        )
    }

    if (!user || !profile || profile.role !== role) {
        return <Navigate to="/" replace />
    }

    return children
}

function App() {

    return (
        <BrowserRouter>

            <Routes>

                {/* Dedicated password recovery route */}

                <Route
                    path="/set-password"
                    element={<SetPassword />}
                />

                {/* Existing application */}

                <Route
                    path="/*"
                    element={
                        <AuthProvider>
                            <MealProvider>

                                <Routes>

                                    <Route
                                        path="/"
                                        element={<Login />}
                                    />

                                    <Route
                                        path="/student"
                                        element={
                                            <ProtectedRoute role="student">
                                                <StudentLayout />
                                            </ProtectedRoute>
                                        }
                                    >

                                        <Route
                                            index
                                            element={<StudentDashboard />}
                                        />

                                        <Route
                                            path="check-in"
                                            element={<CheckIn />}
                                        />

                                        <Route
                                            path="history"
                                            element={<MealHistory />}
                                        />

                                        <Route
                                            path="feedback"
                                            element={<Feedback />}
                                        />

                                        <Route
                                            path="profile"
                                            element={<Profile />}
                                        />

                                        <Route
                                            path="notifications"
                                            element={<Notifications />}
                                        />

                                    </Route>

                                    <Route
                                        path="/admin"
                                        element={
                                            <ProtectedRoute role="admin">
                                                <AdminDashboard />
                                            </ProtectedRoute>
                                        }
                                    />

                                    <Route
                                        path="*"
                                        element={<Navigate to="/" replace />}
                                    />

                                </Routes>

                            </MealProvider>
                        </AuthProvider>
                    }
                />

            </Routes>

        </BrowserRouter>
    )
}

export default App