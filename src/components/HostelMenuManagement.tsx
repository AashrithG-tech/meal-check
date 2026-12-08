import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import {
    Utensils,
    Save,
    Loader2,
    RefreshCw,
    CheckCircle2,
    AlertCircle,
    CalendarDays,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

interface Props {
    hostelId: string
}

interface MenuRow {
    day_of_week: number
    meal_id: string
    title: string
    items: string[]
}

const weekdays = [
    { id: 1, label: 'Monday' },
    { id: 2, label: 'Tuesday' },
    { id: 3, label: 'Wednesday' },
    { id: 4, label: 'Thursday' },
    { id: 5, label: 'Friday' },
    { id: 6, label: 'Saturday' },
    { id: 7, label: 'Sunday' },
]

const mealOptions = [
    { id: 'breakfast', label: 'Breakfast' },
    { id: 'lunch', label: 'Lunch' },
    { id: 'dinner', label: 'Dinner' },
]

export default function HostelMenuManagement({
                                                 hostelId,
                                             }: Props) {

    const [menus, setMenus] = useState<MenuRow[]>([])

    const [day, setDay] = useState(1)
    const [mealId, setMealId] = useState('breakfast')

    const [title, setTitle] = useState('')
    const [itemsText, setItemsText] = useState('')

    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [refreshKey, setRefreshKey] = useState(0)

    const [loadedHostel, setLoadedHostel] = useState('')
    const [loadError, setLoadError] = useState('')
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const busy = useRef(false)

    const existingMenu = menus.find(
        menu =>
            menu.day_of_week === day &&
            menu.meal_id === mealId
    )

    const ready =
        !loading &&
        !loadError &&
        loadedHostel === hostelId

    const items = itemsText
        .split('\n')
        .map(item => item.trim())
        .filter(Boolean)

    const changed =
        title !== (existingMenu?.title ?? '') ||
        itemsText !== (existingMenu?.items.join('\n') ?? '')

    useEffect(() => {

        let active = true

        setLoading(true)
        setLoadedHostel('')
        setMenus([])
        setLoadError('')
        setError('')
        setSuccess('')

        async function loadMenus() {

            try {

                const { data, error } = await supabase
                    .from('hostel_meal_menus')
                    .select('day_of_week, meal_id, title, items')
                    .eq('hostel_id', hostelId)
                    .order('day_of_week')

                if (error) throw error

                if (!active) return

                setMenus((data ?? []) as MenuRow[])
                setLoadedHostel(hostelId)

            } catch (error) {

                console.error('Menu loading error:', error)

                if (active) {
                    setLoadError(
                        'Unable to load the hostel menu.'
                    )
                }

            } finally {

                if (active) setLoading(false)

            }
        }

        void loadMenus()

        return () => {
            active = false
        }

    }, [hostelId, refreshKey])

    useEffect(() => {

        const menu = menus.find(
            row =>
                row.day_of_week === day &&
                row.meal_id === mealId
        )

        setTitle(menu?.title ?? '')
        setItemsText(menu?.items.join('\n') ?? '')

    }, [menus, day, mealId])

    function selectMenu(
        nextDay: number,
        nextMealId: string
    ) {

        if (busy.current) return

        if (
            changed &&
            !window.confirm('Discard unsaved menu changes?')
        ) return

        setDay(nextDay)
        setMealId(nextMealId)
        setError('')
        setSuccess('')
    }

    function reloadMenus() {

        if (busy.current) return

        if (
            changed &&
            !window.confirm('Discard unsaved menu changes?')
        ) return

        setRefreshKey(previous => previous + 1)
    }

    async function saveMenu(
        event: FormEvent<HTMLFormElement>
    ) {

        event.preventDefault()

        if (busy.current || !ready || !changed) return

        const normalizedTitle = title.trim()

        if (
            !normalizedTitle ||
            normalizedTitle.length > 150
        ) {

            setError(
                'Enter a menu title between 1 and 150 characters.'
            )

            return
        }

        if (
            items.length < 1 ||
            items.length > 20
        ) {

            setError(
                'Enter between 1 and 20 food items.'
            )

            return
        }

        if (items.some(item => item.length > 100)) {

            setError(
                'Each food item must be within 100 characters.'
            )

            return
        }

        busy.current = true

        setSaving(true)
        setError('')
        setSuccess('')

        try {

            const { error: saveError } =
                await supabase.rpc(
                    'upsert_hostel_meal_menu',
                    {
                        p_hostel_id: hostelId,
                        p_day_of_week: day,
                        p_meal_id: mealId,
                        p_title: normalizedTitle,
                        p_items: items,
                    }
                )

            if (saveError) throw saveError

            const updated: MenuRow = {
                day_of_week: day,
                meal_id: mealId,
                title: normalizedTitle,
                items,
            }

            setMenus(previous => [

                ...previous.filter(
                    row =>
                        row.day_of_week !== day ||
                        row.meal_id !== mealId
                ),

                updated,

            ])

            setSuccess(
                'Weekly menu saved successfully. Newly generated meal sessions will use this menu.'
            )

        } catch (error) {

            console.error('Menu save error:', error)

            setError(
                'Unable to save the menu. Please try again.'
            )

        } finally {

            busy.current = false
            setSaving(false)

        }
    }

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-6">

            <div className="flex items-center justify-between gap-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary rounded-xl p-3">
                        <Utensils size={24} />
                    </div>

                    <div>

                        <h2 className="text-xl font-bold">
                            Weekly Meal Menu
                        </h2>

                        <p className="text-sm text-gray-500 mt-1">
                            Configure food menus for your hostel.
                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    disabled={loading || saving}
                    onClick={reloadMenus}
                    aria-label="Reload menus"
                    className="border border-gray-200 rounded-xl p-3 text-primary disabled:opacity-40"
                >
                    <RefreshCw
                        size={20}
                        className={loading ? 'animate-spin' : ''}
                    />
                </button>

            </div>

            {loading ? (

                <div className="text-center py-10">

                    <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />

                    <p className="text-sm text-gray-500 mt-3">
                        Loading weekly menus...
                    </p>

                </div>

            ) : loadError ? (

                <div role="alert" className="bg-red-50 text-red-700 rounded-xl p-4">

                    {loadError}

                    <button
                        onClick={reloadMenus}
                        className="block font-semibold text-sm mt-3"
                    >
                        Try Again
                    </button>

                </div>

            ) : (

                <>

                    <div className="bg-green-50 rounded-xl p-4">

                        <div className="flex justify-between items-center">

                            <p className="text-sm font-semibold text-green-700">
                                Weekly menu coverage
                            </p>

                            <p className="font-bold text-green-700">
                                {menus.length}/21
                            </p>

                        </div>

                        <div className="h-2 bg-green-100 rounded-full overflow-hidden mt-3">

                            <div
                                className="h-full bg-primary rounded-full"
                                style={{
                                    width: `${menus.length / 21 * 100}%`,
                                }}
                            />

                        </div>

                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">

                        <label className="block">

                            <span className="text-sm font-medium">
                                Day of the week
                            </span>

                            <select
                                value={day}
                                disabled={saving}
                                onChange={event =>
                                    selectMenu(
                                        Number(event.target.value),
                                        mealId
                                    )
                                }
                                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 mt-2"
                            >

                                {weekdays.map(weekday => (

                                    <option
                                        key={weekday.id}
                                        value={weekday.id}
                                    >
                                        {weekday.label}
                                    </option>

                                ))}

                            </select>

                        </label>

                        <label className="block">

                            <span className="text-sm font-medium">
                                Meal
                            </span>

                            <select
                                value={mealId}
                                disabled={saving}
                                onChange={event =>
                                    selectMenu(
                                        day,
                                        event.target.value
                                    )
                                }
                                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 mt-2"
                            >

                                {mealOptions.map(meal => (

                                    <option
                                        key={meal.id}
                                        value={meal.id}
                                    >
                                        {meal.label}
                                    </option>

                                ))}

                            </select>

                        </label>

                    </div>

                    <form
                        onSubmit={saveMenu}
                        className="space-y-4"
                    >

                        <label className="block">

                            <span className="text-sm font-medium">
                                Menu title
                            </span>

                            <input
                                value={title}
                                required
                                maxLength={150}
                                disabled={saving}
                                onChange={event =>
                                    setTitle(event.target.value)
                                }
                                placeholder="e.g. Special South Indian Thali"
                                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 mt-2 outline-none focus:border-primary"
                            />

                        </label>

                        <label className="block">

                            <span className="text-sm font-medium">
                                Food items — one per line
                            </span>

                            <textarea
                                rows={6}
                                value={itemsText}
                                required
                                maxLength={3000}
                                disabled={saving}
                                onChange={event =>
                                    setItemsText(event.target.value)
                                }
                                placeholder={'Rice\nSambar\nRasam\nChapati\nCurd'}
                                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 mt-2 resize-none outline-none focus:border-primary"
                            />

                        </label>

                        <p className="text-xs text-gray-500">
                            {items.length}/20 food items
                        </p>

                        {/* Student-side preview */}

                        <div className="border border-gray-200 rounded-2xl p-5">

                            <p className="text-xs text-primary font-semibold uppercase">
                                Menu Preview
                            </p>

                            <h3 className="text-lg font-bold mt-3">
                                {title.trim() || 'Menu not configured'}
                            </h3>

                            <div className="flex flex-wrap gap-2 mt-4">

                                {items.map((item, index) => (

                                    <span
                                        key={`${item}-${index}`}
                                        className="bg-gray-100 rounded-lg px-3 py-2 text-xs text-gray-600"
                                    >
                                        {item}
                                    </span>

                                ))}

                            </div>

                        </div>

                        {error && (

                            <div
                                role="alert"
                                className="bg-red-50 text-red-700 rounded-xl p-3 flex gap-2 text-sm"
                            >
                                <AlertCircle size={18} className="shrink-0" />
                                {error}
                            </div>

                        )}

                        {success && (

                            <div
                                role="status"
                                className="bg-green-50 text-green-700 rounded-xl p-3 flex gap-2 text-sm"
                            >
                                <CheckCircle2 size={18} className="shrink-0" />
                                {success}
                            </div>

                        )}

                        <button
                            type="submit"
                            disabled={!ready || saving || !changed}
                            className="w-full bg-primary text-white rounded-xl py-3 font-semibold flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                        >

                            {saving
                                ? <Loader2 size={18} className="animate-spin" />
                                : <Save size={18} />
                            }

                            {saving ? 'Saving Menu...' : 'Save Weekly Menu'}

                        </button>

                    </form>

                    {/* Weekly overview */}

                    <div>

                        <div className="flex items-center gap-2 mb-4">

                            <CalendarDays size={20} className="text-primary" />

                            <h3 className="font-bold">
                                Weekly Menu Overview
                            </h3>

                        </div>

                        <div className="overflow-x-auto border border-gray-200 rounded-xl">

                            <table className="w-full text-sm min-w-[600px]">

                                <thead className="bg-gray-50 text-gray-600">

                                <tr>

                                    <th className="p-3 text-left">Day</th>

                                    {mealOptions.map(meal => (
                                        <th
                                            key={meal.id}
                                            className="p-3 text-left"
                                        >
                                            {meal.label}
                                        </th>
                                    ))}

                                </tr>

                                </thead>

                                <tbody>

                                {weekdays.map(weekday => (

                                    <tr
                                        key={weekday.id}
                                        className="border-t border-gray-100"
                                    >

                                        <td className="p-3 font-medium">
                                            {weekday.label}
                                        </td>

                                        {mealOptions.map(meal => {

                                            const menu = menus.find(
                                                row =>
                                                    row.day_of_week === weekday.id &&
                                                    row.meal_id === meal.id
                                            )

                                            return (

                                                <td
                                                    key={meal.id}
                                                    className="p-3"
                                                >

                                                    <button
                                                        type="button"
                                                        disabled={saving}
                                                        onClick={() =>
                                                            selectMenu(
                                                                weekday.id,
                                                                meal.id
                                                            )
                                                        }
                                                        className={`text-left text-xs font-medium ${
                                                            menu
                                                                ? 'text-green-700'
                                                                : 'text-gray-400'
                                                        }`}
                                                    >

                                                        {menu?.title || 'Not configured'}

                                                    </button>

                                                </td>

                                            )
                                        })}

                                    </tr>

                                ))}

                                </tbody>

                            </table>

                        </div>

                    </div>

                    <p className="text-xs text-gray-500 leading-relaxed">

                        Weekly menu updates apply to newly generated
                        meal sessions. Existing daily menu snapshots
                        and historical records remain unchanged.

                    </p>

                </>

            )}

        </section>
    )
}