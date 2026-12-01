import { supabase } from './supabase'
import type { MealFeedback } from '../types'

interface FeedbackRow {
    id: string
    student_id: string
    meal_id: string
    meal_date: string
    rating: number
    tags: string[]
    comment: string
    created_at: string
    profiles: {
        name: string
    } | null
}

export function getFeedbackDate(): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date())
}

export async function fetchFeedback(
    studentId?: string
): Promise<MealFeedback[]> {

    let query = supabase
        .from('meal_feedback')
        .select(`
            id,
            student_id,
            meal_id,
            meal_date,
            rating,
            tags,
            comment,
            created_at,
            profiles!meal_feedback_student_id_fkey(name)
        `)
        .eq('meal_date', getFeedbackDate())
        .order('created_at', { ascending: false })

    if (studentId) {
        query = query.eq('student_id', studentId)
    }

    const { data, error } = await query

    if (error) throw error

    const rows = (data ?? []) as unknown as FeedbackRow[]

    return rows.map(row => ({
        id: row.id,
        studentId: row.student_id,
        mealId: row.meal_id,
        mealDate: row.meal_date,
        rating: row.rating,
        tags: row.tags ?? [],
        comment: row.comment ?? '',
        date: row.created_at,
        studentName: row.profiles?.name ?? 'Student',
    }))
}

interface SubmitFeedbackInput {
    studentId: string
    mealId: string
    rating: number
    tags: string[]
    comment: string
}

export async function submitMealFeedback(
    input: SubmitFeedbackInput
): Promise<void> {

    const { error } = await supabase
        .from('meal_feedback')
        .insert({
            student_id: input.studentId,
            meal_id: input.mealId,
            meal_date: getFeedbackDate(),
            rating: input.rating,
            tags: input.tags,
            comment: input.comment.trim(),
        })

    if (error) {
        if (error.code === '23505') {
            throw new Error(
                'You have already reviewed this meal today.'
            )
        }

        if (error.code === '42501') {
            throw new Error(
                'Feedback is allowed only for verified meals.'
            )
        }

        throw error
    }
}