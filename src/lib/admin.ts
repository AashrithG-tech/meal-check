import { supabase } from './supabase'
import type { MealPhase } from '../types'

export interface Hostel {
    id: string
    name: string
    code: string
    capacity: number
    institution_id: string
}

export type RosterStatus =
    | 'captured'
    | 'legacy_unknown'
    | 'late_unavailable'

export interface HostelMealAnalytics {

    roster_status: RosterStatus
    session_id: string
    meal_id: string
    meal_date: string
    phase: MealPhase
    attendance_open: boolean

    total_students: number | null
    confirmed_students: number
    skipping_students: number
    pending_students: number | null

    checked_in_students: number
    awaiting_checkin: number
    no_show_students: number

    recommended_portions: number | null
    potential_portions_saved: number | null
    attendance_rate: number | null
}

export interface StudentStatistics {
    total_students: number
    active_students: number
    inactive_students: number
    assigned_students: number
    unassigned_students: number
}

export interface FeedbackSummary {
    total_reviews: number
    average_rating: number | null
    five_star: number
    four_star: number
    three_star: number
    two_star: number
    one_star: number
}

export async function fetchManagedHostels():
    Promise<Hostel[]> {

    const { data: institutionId, error: institutionError } =
        await supabase.rpc('current_institution_id')

    if (institutionError) throw institutionError

    if (!institutionId) {
        throw new Error('No active institution assigned')
    }

    const { data, error } = await supabase
        .from('hostels')
        .select('id, name, code, capacity, institution_id')
        .eq('institution_id', institutionId)
        .eq('is_active', true)
        .order('name')

    if (error) throw error

    return (data ?? []) as Hostel[]
}

export async function fetchHostelAnalytics(
    hostelId: string,
    bufferPercent = 5
): Promise<HostelMealAnalytics[]> {

    if (
        !Number.isInteger(bufferPercent) ||
        bufferPercent < 0 ||
        bufferPercent > 100
    ) {
        throw new Error('Invalid preparation buffer')
    }

    const { data, error } = await supabase.rpc(
        'get_hostel_meal_analytics',
        {
            p_hostel_id: hostelId,
            p_buffer_percent: bufferPercent,
        }
    )

    if (error) throw error

    const rows = (data ?? []) as HostelMealAnalytics[]

    const sessionIds = rows.map(
        row => row.session_id
    )

    if (sessionIds.length === 0) {
        return []
    }

    const {
        data: rosterRows,
        error: rosterError,
    } = await supabase
        .from('hostel_meal_sessions')
        .select('id, roster_status')
        .eq('hostel_id', hostelId)
        .in('id', sessionIds)

    if (rosterError) throw rosterError

    if (
        !rosterRows ||
        rosterRows.length !== sessionIds.length
    ) {

        throw new Error(
            'Unable to verify analytics roster integrity'
        )

    }

    const rosterMap = new Map(
        rosterRows.map(row => [
            row.id,
            row.roster_status,
        ])
    )

    return rows.map(row => {

        const status =
            rosterMap.get(row.session_id)

        if (
            status !== 'captured' &&
            status !== 'legacy_unknown' &&
            status !== 'late_unavailable'
        ) {

            throw new Error(
                'Invalid analytics roster status'
            )

        }

        return {
            ...row,
            roster_status: status,
        }

    })
}

export async function fetchStudentStatistics(
    hostelId: string
): Promise<StudentStatistics> {

    const { data, error } = await supabase.rpc(
        'get_student_statistics',
        {
            p_hostel_id: hostelId,
        }
    )

    if (error) throw error

    const row = Array.isArray(data)
        ? data[0]
        : data

    if (!row) {
        throw new Error('Student statistics unavailable')
    }

    return row as StudentStatistics
}

export async function fetchFeedbackSummary(
    hostelId: string,
    days = 7
): Promise<FeedbackSummary> {

    const { data, error } = await supabase.rpc(
        'get_hostel_feedback_summary',
        {
            p_hostel_id: hostelId,
            p_days: days,
        }
    )

    if (error) throw error

    const row = Array.isArray(data)
        ? data[0]
        : data

    if (!row) {
        throw new Error('Feedback summary unavailable')
    }

    return row as FeedbackSummary
}