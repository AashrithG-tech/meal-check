import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
} from 'react-router-dom'

import type { ReactNode } from 'react'

import Login from './pages/Login'
import StudentDashboard from './pages/student/StudentDashboard'
import AdminDashboard from './pages/admin/AdminDashboard'
import CheckIn from './pages/student/CheckIn'
import Feedback from './pages/student/Feedback'
import MealHistory from './pages/student/MealHistory'
import Profile from './pages/student/Profile'
import Notifications from './pages/student/Notifications'

import StudentLayout from './layouts/StudentLayout'
import { MealProvider } from './context/MealContext'

function ProtectedRoute({
                            children,
                            role,
                        }: {
    children: ReactNode
    role: 'student' | 'admin'
}) {
    const currentRole = sessionStorage.getItem('mealcheck-role')

    if (currentRole !== role) {
        return <Navigate to="/" replace />
    }

    return children
}

function App() {
    return (
        <MealProvider>
            <BrowserRouter>
                <Routes>

                    {/* Login Page */}

                    <Route path="/" element={<Login />} />

                    {/* Protected Student Routes */}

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

                    {/* Protected Admin Route */}

                    <Route
                        path="/admin"
                        element={
                            <ProtectedRoute role="admin">
                                <AdminDashboard />
                            </ProtectedRoute>
                        }
                    />

                    {/* Fallback Route */}

                    <Route
                        path="*"
                        element={<Navigate to="/" replace />}
                    />

                </Routes>
            </BrowserRouter>
        </MealProvider>
    )
}

export default App