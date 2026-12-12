import './components/ThemeToggle'
import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'

import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
} from 'react-router-dom'

import Login from './pages/Login'
import StudentLayout from './layouts/StudentLayout'
import ErrorBoundary from './components/ErrorBoundary'

import { MealProvider } from './context/MealContext'
import { AuthProvider, useAuth } from './context/AuthContext'


// =====================================================
// ROUTE-LEVEL CODE SPLITTING
// =====================================================

const SetPassword = lazy(
    () => import('./pages/SetPassword')
)

const StudentDashboard = lazy(
    () => import('./pages/student/StudentDashboard')
)

const AdminDashboard = lazy(
    () => import('./pages/admin/AdminDashboard')
)

const CheckIn = lazy(
    () => import('./pages/student/CheckIn')
)

const Feedback = lazy(
    () => import('./pages/student/Feedback')
)

const MealHistory = lazy(
    () => import('./pages/student/MealHistory')
)

const Profile = lazy(
    () => import('./pages/student/Profile')
)

const Notifications = lazy(
    () => import('./pages/student/Notifications')
)


// =====================================================
// SHARED LOADING COMPONENT
// =====================================================

function PageLoader({
                        message = 'Loading MealCheck...',
                        fullScreen = false,
                    }: {
    message?: string
    fullScreen?: boolean
}) {

    return (

        <div
            role="status"
            aria-live="polite"
            className={`
                bg-background
                flex items-center justify-center
                ${fullScreen ? 'min-h-screen' : 'min-h-[50vh]'}
            `}
        >

            <div className="text-center p-6">

                <div className="w-10 h-10 border-4 border-gray-200 border-t-primary rounded-full animate-spin mx-auto mb-4" />

                <p className="text-gray-500 text-sm">

                    {message}

                </p>

            </div>

        </div>

    )

}


// =====================================================
// LAZY PAGE BOUNDARY
// =====================================================

function LazyPage({
                      children,
                      fullScreen = false,
                  }: {
    children: ReactNode
    fullScreen?: boolean
}) {

    return (

        <Suspense
            fallback={
                <PageLoader
                    message="Loading page..."
                    fullScreen={fullScreen}
                />
            }
        >

            {children}

        </Suspense>

    )

}


// =====================================================
// AUTHORIZATION
// =====================================================

function ProtectedRoute({
                            children,
                            role,
                        }: {
    children: ReactNode
    role: 'student' | 'admin'
}) {

    const {
        user,
        profile,
        loading,
    } = useAuth()

    if (loading) {

        return (

            <PageLoader
                message="Verifying your account..."
                fullScreen
            />

        )

    }

    if (
        !user ||
        !profile ||
        profile.role !== role
    ) {

        return <Navigate to="/" replace />

    }

    return children

}


// =====================================================
// APPLICATION ROUTES
// =====================================================

function App() {

    return (

        <ErrorBoundary>

            <BrowserRouter>

                <Routes>

                    {/* Independent password activation route */}

                    <Route
                        path="/set-password"
                        element={
                            <LazyPage fullScreen>
                                <SetPassword />
                            </LazyPage>
                        }
                    />


                    {/* Authenticated application */}

                    <Route
                        path="/*"
                        element={

                            <AuthProvider>

                                <MealProvider>

                                    <Routes>

                                        {/* Login */}

                                        <Route
                                            path="/"
                                            element={<Login />}
                                        />


                                        {/* Student portal */}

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
                                                element={
                                                    <LazyPage>
                                                        <StudentDashboard />
                                                    </LazyPage>
                                                }
                                            />

                                            <Route
                                                path="check-in"
                                                element={
                                                    <LazyPage>
                                                        <CheckIn />
                                                    </LazyPage>
                                                }
                                            />

                                            <Route
                                                path="history"
                                                element={
                                                    <LazyPage>
                                                        <MealHistory />
                                                    </LazyPage>
                                                }
                                            />

                                            <Route
                                                path="feedback"
                                                element={
                                                    <LazyPage>
                                                        <Feedback />
                                                    </LazyPage>
                                                }
                                            />

                                            <Route
                                                path="profile"
                                                element={
                                                    <LazyPage>
                                                        <Profile />
                                                    </LazyPage>
                                                }
                                            />

                                            <Route
                                                path="notifications"
                                                element={
                                                    <LazyPage>
                                                        <Notifications />
                                                    </LazyPage>
                                                }
                                            />

                                        </Route>


                                        {/* Administrator portal */}

                                        <Route
                                            path="/admin"
                                            element={

                                                <ProtectedRoute role="admin">

                                                    <LazyPage fullScreen>

                                                        <AdminDashboard />

                                                    </LazyPage>

                                                </ProtectedRoute>

                                            }
                                        />


                                        {/* Unknown routes */}

                                        <Route
                                            path="*"
                                            element={
                                                <Navigate
                                                    to="/"
                                                    replace
                                                />
                                            }
                                        />

                                    </Routes>

                                </MealProvider>

                            </AuthProvider>

                        }
                    />

                </Routes>

            </BrowserRouter>

        </ErrorBoundary>

    )

}

export default App