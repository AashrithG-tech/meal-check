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