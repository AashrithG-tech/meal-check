export type MealType = 'Breakfast' | 'Lunch' | 'Dinner'

export type MealStatus = 'eating' | 'skipping' | 'pending'

export interface Meal {
    id: string
    type: MealType
    name: string
    items: string[]
    time: string
    cutoff: string
    locked: boolean
}

export interface MealResponse {
    mealId: string
    status: MealStatus
    checkedIn: boolean
}

export interface Student {
    id: string
    name: string
    room: string
    block: string
}

export type MealPhase = 'open' | 'locked' | 'closed'

export interface MealFeedback {
    id: string
    studentId: string
    mealId: string
    mealDate: string
    rating: number
    tags: string[]
    comment: string
    date: string
    studentName: string
}

export interface MealHistoryRecord {
    id: string
    mealId: string
    mealDate: string
    status: MealStatus
    checkedIn: boolean
    phase: MealPhase | null
    rating: number | null
    updatedAt: string
}

export interface MealHistoryStats {
    confirmed: number
    attended: number
    skipped: number
    missed: number
    attendanceRate: number | null
    averageRating: number | null
}