import { useEffect, useState } from 'react'

import { useAuth } from '../context/AuthContext'

import {
    fetchUnreadNotificationCount,
} from '../lib/notifications'

interface UnreadState {
    userId: string
    count: number | null
}

export default function useUnreadNotifications() {

    const { user } = useAuth()

    const userId = user?.id

    const [state, setState] =
        useState<UnreadState | null>(null)

    useEffect(() => {

        if (!userId) {
            setState(null)
            return
        }

        let active = true
        let fetching = false

        async function refresh() {

            if (!active || fetching) return

            fetching = true

            try {

                const count =
                    await fetchUnreadNotificationCount()

                if (active) {

                    setState({
                        userId: userId!,
                        count,
                    })

                }

            } catch {

                if (active) {

                    setState({
                        userId: userId!,
                        count: null,
                    })

                }

            } finally {

                fetching = false

            }

        }

        void refresh()

        const interval = window.setInterval(() => {

            if (document.visibilityState === 'visible') {
                void refresh()
            }

        }, 30000)

        function handleVisibilityChange() {

            if (document.visibilityState === 'visible') {
                void refresh()
            }

        }

        window.addEventListener('focus', refresh)

        document.addEventListener(
            'visibilitychange',
            handleVisibilityChange
        )

        return () => {

            active = false

            window.clearInterval(interval)

            window.removeEventListener(
                'focus',
                refresh
            )

            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange
            )

        }

    }, [userId])

    return state?.userId === userId
        ? state?.count ?? null
        : null

}