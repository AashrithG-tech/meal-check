
import {
    useEffect,
    useState,
    useCallback,
} from 'react'

import { useAuth } from '../context/AuthContext'
import { fetchMealHistory } from '../lib/history'
import type { MealHistoryRecord } from '../types'

export function useMealHistory() {
    const { user } = useAuth()
    const studentId = user?.id

    const [records, setRecords] =
        useState<MealHistoryRecord[]>([])

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)

    const refresh = useCallback(() => {
        setRefreshKey(previous => previous + 1)
    }, [])

    useEffect(() => {
        let active = true

        setRecords([])
        setLoading(true)
        setError('')

        async function loadHistory() {
            if (!studentId) {
                if (active) setLoading(false)
                return
            }

            try {
                const data =
                    await fetchMealHistory(studentId)

                if (active) {
                    setRecords(data)
                }
            } catch (error) {
                console.error(
                    'Meal history loading failed:',
                    error
                )

                if (active) {
                    setError(
                        'Unable to load meal history. Please try again.'
                    )
                }
            } finally {
                if (active) {
                    setLoading(false)
                }
            }
        }

        void loadHistory()

        return () => {
            active = false
        }
    }, [studentId, refreshKey])

    return {
        records,
        loading,
        error,
        refresh,
    }
}
