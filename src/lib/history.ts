import { supabase } from './supabase'

import type {
    MealHistoryRecord,
    MealHistoryStats,
    MealStatus,
} from '../types'

interface HistoryRow {
    session_id: string
    hostel_name: string
    meal_id: string
    meal_date: string
    status: MealStatus
    checked_in: boolean
    checked_in_at: string | null
    attendance_status:
        | 'attended'
        | 'skipped'
        | 'missed'
        | 'confirmed'
        | 'pending'
    rating: number | null
    feedback_submitted: boolean
}

const HISTORY_DAYS = 90

export function getHistoryToday(): string {

    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date())

}

export function getStartDate(days: number): string {

    const date = new Date(
        `${getHistoryToday()}T00:00:00Z`
    )

    date.setUTCDate(
        date.getUTCDate() - (days - 1)
    )

    return date.toISOString().slice(0, 10)

}

export async function fetchMealHistory(
    studentId: string
): Promise<MealHistoryRecord[]> {

    // Verify that the requested identity matches the
    // currently authenticated student.

    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser()

    if (authError) throw authError

    if (!user || user.id !== studentId) {

        throw new Error(
            'Unauthorized meal history request'
        )

    }

    // Fetch session-based history through the secure RPC.
    // The server derives student identity from auth.uid().

    const { data, error } = await supabase.rpc(
        'get_student_meal_history',
        {
            p_days: HISTORY_DAYS,
        }
    )

    if (error) throw error

    const rows = (data ?? []) as HistoryRow[]

    return rows.map(row => ({

        id: row.session_id,

        mealId: row.meal_id,

        mealDate: row.meal_date,

        status: row.status,

        checkedIn: row.checked_in,

        phase:
            row.attendance_status === 'missed'
                ? 'closed'
                : null,

        rating: row.rating,

        updatedAt:
            row.checked_in_at ??
            `${row.meal_date}T00:00:00+05:30`,

    }))

}

export function getMealHistoryStats(
    records: MealHistoryRecord[]
): MealHistoryStats {

    const confirmed = records.filter(
        record => record.status === 'eating'
    ).length

    const attended = records.filter(
        record => record.checkedIn
    ).length

    const skipped = records.filter(
        record => record.status === 'skipping'
    ).length

    const missed = records.filter(
        record =>
            record.status === 'eating' &&
            !record.checkedIn &&
            record.phase === 'closed'
    ).length

    const completedConfirmations =
        attended + missed

    const attendanceRate =
        completedConfirmations > 0
            ? Math.round(
                attended / completedConfirmations * 100
            )
            : null

    const ratings = records
        .map(record => record.rating)
        .filter(
            (rating): rating is number =>
                rating !== null
        )

    const averageRating =
        ratings.length > 0
            ? Number(
                (
                    ratings.reduce(
                        (sum, rating) => sum + rating,
                        0
                    ) / ratings.length
                ).toFixed(1)
            )
            : null

    return {
        confirmed,
        attended,
        skipped,
        missed,
        attendanceRate,
        averageRating,
    }



}

export { getMealHistoryStats as calculateHistoryStats }