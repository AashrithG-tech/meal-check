
import {
    createContext,
    useContext,
    useEffect,
    useState,
} from 'react'

import type { ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

interface Profile {
    id: string
    name: string
    student_id: string | null
    role: 'student' | 'admin'
    room: string | null
    block: string | null
}

interface AuthContextType {
    user: User | null
    profile: Profile | null
    loading: boolean
    logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(
    undefined
)

export function AuthProvider({
                                 children,
                             }: {
    children: ReactNode
}) {
    const [user, setUser] = useState<User | null>(null)
    const [profile, setProfile] = useState<Profile | null>(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        let active = true
        let requestId = 0

        const { data: { subscription } } =
            supabase.auth.onAuthStateChange((_event, session) => {
                const currentRequest = ++requestId
                const currentUser = session?.user ?? null

                setUser(currentUser)
                setProfile(null)
                setLoading(true)

                if (!currentUser) {
                    setLoading(false)
                    return
                }

                setTimeout(async () => {
                    if (!active || currentRequest !== requestId) return

                    try {
                        const { data, error } = await supabase
                            .from('profiles')
                            .select('*')
                            .eq('id', currentUser.id)
                            .single()

                        if (!active || currentRequest !== requestId) return

                        if (error) {
                            console.error(error)
                            setProfile(null)
                        } else {
                            setProfile(data)
                        }
                    } catch (error) {
                        console.error(error)
                    } finally {
                        if (active && currentRequest === requestId) {
                            setLoading(false)
                        }
                    }
                }, 0)
            })

        return () => {
            active = false
            subscription.unsubscribe()
        }
    }, [])

    async function logout() {
        const { error } = await supabase.auth.signOut()

        if (error) throw error

        sessionStorage.removeItem('mealcheck-role')
    }

    return (
        <AuthContext.Provider
            value={{ user, profile, loading, logout }}
        >
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    const context = useContext(AuthContext)

    if (!context) {
        throw new Error(
            'useAuth must be used inside AuthProvider'
        )
    }

    return context
}
