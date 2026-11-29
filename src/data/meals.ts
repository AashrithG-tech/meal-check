import type { Meal, Student } from '../types'

export const student: Student = {
    id: 'MC-2024-098',
    name: 'Devon Lane',
    room: '204',
    block: 'Block A',
}

export const meals: Meal[] = [
    {
        id: 'breakfast',
        type: 'Breakfast',
        name: 'Aloo Paratha & Veg Gravy',
        items: ['Aloo Paratha', 'Veg Gravy', 'Tea', 'Pickle'],
        time: '7:30 AM - 9:30 AM',
        cutoff: '6:30 AM',
        locked: false,
    },
    {
        id: 'lunch',
        type: 'Lunch',
        name: 'Special Veg Thali',
        items: ['Rice', 'Dal Fry', 'Veg Sabzi', 'Roti', 'Buttermilk'],
        time: '12:30 PM - 2:30 PM',
        cutoff: '11:30 AM',
        locked: false,
    },
    {
        id: 'dinner',
        type: 'Dinner',
        name: 'Paneer & Naan',
        items: ['Kadai Paneer', 'Butter Naan', 'Salad', 'Kheer'],
        time: '7:30 PM - 9:30 PM',
        cutoff: '6:30 PM',
        locked: false,
    },


]

export type MealPhase = 'open' | 'locked' | 'closed'