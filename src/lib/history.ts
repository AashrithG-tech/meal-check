
import { supabase } from './supabase'
import type {
    MealHistoryRecord,
    MealHistoryStats,
    MealStatus,
    MealPhase,
} from '../types'

interface ResponseRow {
    id: string
    meal_id: string
    meal_date: string
    status: MealStatus
    checked_in: boolean
    updated_at: string
}

interface PhaseRow {
    meal_id: string
    meal_date: string
    phase: MealPhase
}

interface RatingRow {
    meal_id: string
    meal_date: string
    rating: number
}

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

    const responses: ResponseRow[] = []
    const phases: PhaseRow[] = []
    const ratings: RatingRow[] = []

    const today = getHistoryToday()
    const pageSize = 500

    // Fetch all response records in batches.

    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase
            .from('meal_responses')
            .select(`
                id,
                meal_id,
                meal_date,
                status,
                checked_in,
                updated_at
            `)
            .eq('student_id', studentId)
            .lte('meal_date', today)
            .order('meal_date', { ascending: false })
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1)

        if (error) throw error

        const rows = (data ?? []) as ResponseRow[]

        responses.push(...rows)

        if (rows.length < pageSize) break
    }

    if (responses.length === 0) return []

    const earliestDate =
        responses[responses.length - 1].meal_date

    // Fetch service phases for the recorded period.

    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase
            .from('meal_phases')
            .select('meal_id, meal_date, phase')
            .gte('meal_date', earliestDate)
            .lte('meal_date', today)
            .order('meal_date', { ascending: false })
            .order('meal_id', { ascending: true })
            .range(offset, offset + pageSize - 1)

        if (error) throw error

        const rows = (data ?? []) as PhaseRow[]

        phases.push(...rows)

        if (rows.length < pageSize) break
    }

    // Fetch the student's historical ratings.

    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase
            .from('meal_feedback')
            .select('meal_id, meal_date, rating')
            .eq('student_id', studentId)
            .gte('meal_date', earliestDate)
            .lte('meal_date', today)
            .order('meal_date', { ascending: false })
            .order('meal_id', { ascending: true })
            .range(offset, offset + pageSize - 1)

        if (error) throw error

        const rows = (data ?? []) as RatingRow[]

        ratings.push(...rows)

        if (rows.length < pageSize) break
    }

    const phaseMap = new Map(
        phases.map(row => [
            `${row.meal_date}-${row.meal_id}`,
            row.phase,
        ])
    )

    const ratingMap = new Map(
        ratings.map(row => [
            `${row.meal_date}-${row.meal_id}`,
            row.rating,
        ])
    )

    return responses.map(row => {
        const key = `${row.meal_date}-${row.meal_id}`

        return {
            id: row.id,
            mealId: row.meal_id,
            mealDate: row.meal_date,
            status: row.status,
            checkedIn: row.checked_in,
            phase: phaseMap.get(key) ?? null,
            rating: ratingMap.get(key) ?? null,
            updatedAt: row.updated_at,
        }
    })
}

export function calculateHistoryStats(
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

    const completed = attended + missed

    const ratings = records
        .map(record => record.rating)
        .filter(
            (rating): rating is number =>
                rating !== null
        )

    return {
        confirmed,
        attended,
        skipped,
        missed,

        attendanceRate: completed > 0
            ? Math.round(
                (attended / completed) * 100
            )
            : null,

        averageRating: ratings.length > 0
            ? ratings.reduce(
            (sum, rating) => sum + rating,
            0
        ) / ratings.length
            : null,
    }
}
