import { useEffect, useRef, useState } from 'react'

import {
    Bell,
    Clock,
    Utensils,
    Star,
    Leaf,
    ChefHat,
    AlertTriangle,
    CheckCheck,
    CheckCircle2,
    RefreshCw,
    Loader2,
    AlertCircle,
} from 'lucide-react'

import { useAuth } from '../context/AuthContext'

import {
    fetchNotifications,
    fetchUnreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    formatNotificationTime,
    formatResolutionReason,
} from '../lib/notifications'

import type {
    MealNotification,
    NotificationType,
    NotificationFilter,
} from '../lib/notifications'

function getAppearance(type: NotificationType) {

    switch (type) {

        case 'declaration_reminder':
        case 'declaration_closed':

            return {
                Icon: Clock,
                color: 'text-amber-600',
                background: 'bg-amber-50',
            }

        case 'attendance_reminder':
        case 'menu_announcement':

            return {
                Icon: Utensils,
                color: 'text-green-600',
                background: 'bg-green-50',
            }

        case 'feedback_reminder':

            return {
                Icon: Star,
                color: 'text-blue-600',
                background: 'bg-blue-50',
            }

        case 'low_response_coverage':

            return {
                Icon: AlertTriangle,
                color: 'text-amber-600',
                background: 'bg-amber-50',
            }

        case 'preparation_summary':

            return {
                Icon: ChefHat,
                color: 'text-primary',
                background: 'bg-green-50',
            }

        case 'waste_record_reminder':

            return {
                Icon: Leaf,
                color: 'text-green-600',
                background: 'bg-green-50',
            }

        default:

            return {
                Icon: Bell,
                color: 'text-gray-600',
                background: 'bg-gray-100',
            }
    }
}

function NotificationCentreContent({
                                       userId,
                                   }: {
    userId: string
}) {

    const [notifications, setNotifications] =
        useState<MealNotification[]>([])

    const [unreadCount, setUnreadCount] =
        useState<number | null>(null)

    const [filter, setFilter] =
        useState<NotificationFilter>('all')

    const [loading, setLoading] =
        useState(true)

    const [refreshing, setRefreshing] =
        useState(false)

    const [busy, setBusy] =
        useState(false)

    const [error, setError] =
        useState('')

    const [actionError, setActionError] =
        useState('')

    const [refreshKey, setRefreshKey] =
        useState(0)

    const [loadedKey, setLoadedKey] =
        useState('')

    const mutationRef = useRef(false)

    const requestKey =
        `${userId}:${filter}:${refreshKey}`

    const ready =
        !loading &&
        !error &&
        loadedKey === requestKey

    useEffect(() => {

        let active = true
        let fetching = false

        setLoading(true)
        setError('')
        setLoadedKey('')
        setUnreadCount(null)

        async function refresh() {

            if (
                !active ||
                fetching ||
                mutationRef.current
            ) return

            fetching = true
            setRefreshing(true)

            try {

                const [rows, count] =
                    await Promise.all([
                        fetchNotifications(filter),
                        fetchUnreadNotificationCount(),
                    ])

                if (
                    !active ||
                    mutationRef.current
                ) return

                setNotifications(rows)
                setUnreadCount(count)
                setLoadedKey(requestKey)
                setError('')

            } catch {

                if (!active) return

                setNotifications([])
                setUnreadCount(null)
                setLoadedKey('')

                setError(
                    'Unable to load notifications. Please refresh.'
                )

            } finally {

                fetching = false

                if (active) {

                    setLoading(false)
                    setRefreshing(false)

                }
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

        document.addEventListener(
            'visibilitychange',
            handleVisibilityChange
        )

        return () => {

            active = false

            window.clearInterval(interval)

            document.removeEventListener(
                'visibilitychange',
                handleVisibilityChange
            )
        }

    }, [requestKey, filter])

    async function readOne(
        notification: MealNotification
    ) {

        if (
            mutationRef.current ||
            !ready ||
            notification.read_at ||
            notification.resolved_at
        ) return

        mutationRef.current = true
        setBusy(true)
        setActionError('')

        try {

            const recorded =
                await markNotificationRead(
                    notification.id
                )

            if (!recorded) {
                throw new Error(
                    'Notification is no longer available.'
                )
            }

        } catch {

            setActionError(
                'Unable to confirm the update. Please refresh.'
            )

        } finally {

            mutationRef.current = false

            setBusy(false)
            setRefreshKey(previous => previous + 1)

        }
    }

    async function readAll() {

        if (
            mutationRef.current ||
            !ready ||
            !unreadCount
        ) return

        mutationRef.current = true

        setBusy(true)
        setActionError('')

        try {

            await markAllNotificationsRead()

        } catch {

            setActionError(
                'Unable to confirm the update. Please refresh.'
            )

        } finally {

            mutationRef.current = false

            setBusy(false)
            setRefreshKey(previous => previous + 1)

        }
    }

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-5">

            <div className="flex flex-wrap items-center justify-between gap-3">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary rounded-xl p-3">

                        <Bell size={24} />

                    </div>

                    <div>

                        <h2 className="text-xl font-bold">

                            Notifications

                        </h2>

                        <p className="text-sm text-gray-500 mt-1">

                            {ready && unreadCount !== null
                                ? `${unreadCount} unread notifications`
                                : 'Your MealCheck updates'}

                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    aria-label="Refresh notifications"
                    disabled={refreshing || busy}
                    onClick={() => {

                        setActionError('')
                        setRefreshKey(previous => previous + 1)

                    }}
                    className="border border-gray-200 rounded-xl p-3 disabled:opacity-40"
                >

                    <RefreshCw
                        size={18}
                        className={
                            refreshing ? 'animate-spin' : ''
                        }
                    />

                </button>

            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">

                <div className="flex flex-wrap gap-1 bg-gray-100 rounded-xl p-1">

                    {(
                        [
                            ['all', 'All'],
                            ['unread', 'Unread'],
                            ['resolved', 'Resolved'],
                        ] as const
                    ).map(([value, label]) => (

                        <button
                            key={value}
                            type="button"
                            disabled={busy}
                            aria-pressed={filter === value}
                            onClick={() => {

                                setFilter(value)
                                setActionError('')

                            }}
                            className={`px-3 py-2 rounded-lg text-sm font-medium ${
                                filter === value
                                    ? 'bg-white text-primary shadow-sm'
                                    : 'text-gray-500'
                            }`}
                        >

                            {label}

                        </button>

                    ))}

                </div>

                <button
                    type="button"
                    onClick={() => void readAll()}
                    disabled={
                        !ready ||
                        busy ||
                        !unreadCount
                    }
                    className="flex items-center gap-2 text-primary text-sm font-semibold disabled:opacity-40"
                >

                    <CheckCheck size={18} />

                    Mark all read

                </button>

            </div>

            {actionError && (

                <div
                    role="alert"
                    className="bg-red-50 text-red-700 rounded-xl p-3 text-sm"
                >

                    {actionError}

                </div>

            )}

            {loading || loadedKey !== requestKey && !error ? (

                <div className="text-center py-10">

                    <Loader2 className="animate-spin text-primary mx-auto" />

                    <p className="text-sm text-gray-500 mt-3">

                        Loading notifications...

                    </p>

                </div>

            ) : error ? (

                <div role="alert" className="bg-red-50 text-red-700 rounded-xl p-4 flex gap-3">

                    <AlertCircle size={20} className="shrink-0" />

                    <p className="text-sm">

                        {error}

                    </p>

                </div>

            ) : notifications.length === 0 ? (

                <div className="text-center py-10">

                    <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mx-auto">

                        <CheckCircle2
                            size={32}
                            className="text-primary"
                        />

                    </div>

                    <h3 className="font-semibold mt-4">

                        {filter === 'unread'
                            ? "You're all caught up!"
                            : filter === 'resolved'
                                ? 'No resolved notifications yet'
                                : 'No notifications yet'}

                    </h3>

                    <p className="text-sm text-gray-500 mt-2">

                        Meal reminders and updates will appear here.

                    </p>

                </div>

            ) : (

                <div className="space-y-3">

                    {notifications.map(notification => {

                        const {
                            Icon,
                            color,
                            background,
                        } = getAppearance(
                            notification.notification_type
                        )

                        const resolved =
                            Boolean(notification.resolved_at)

                        const unread =
                            !notification.read_at && !resolved

                        return (

                            <article
                                key={notification.id}
                                className={`border rounded-xl p-4 ${
                                    unread
                                        ? 'bg-green-50/40 border-green-100'
                                        : 'bg-white border-gray-100'
                                }`}
                            >

                                <div className="flex items-start gap-3">

                                    <div className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-xl ${background}`}>

                                        <Icon
                                            size={22}
                                            className={color}
                                        />

                                    </div>

                                    <div className="flex-1 min-w-0">

                                        <div className="flex flex-wrap items-center gap-2">

                                            <h3 className={`text-sm break-words ${
                                                unread
                                                    ? 'font-bold'
                                                    : 'font-medium'
                                            }`}>

                                                {notification.title}

                                            </h3>

                                            {unread && (

                                                <span className="w-2 h-2 bg-primary rounded-full" />

                                            )}

                                            {resolved && (

                                                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-600 px-2 py-1 text-xs font-medium">

                                                    <CheckCircle2 size={12} />

                                                    Resolved

                                                </span>

                                            )}

                                        </div>

                                        <p className="text-sm text-gray-600 mt-2 leading-relaxed break-words">

                                            {notification.message}

                                        </p>

                                        <p className="text-xs text-gray-400 mt-3">

                                            {formatNotificationTime(
                                                notification.created_at
                                            )}

                                        </p>

                                        {notification.resolved_at && (

                                            <div className="bg-gray-50 rounded-lg p-3 mt-3 space-y-1">

                                                <p className="text-xs font-semibold text-gray-700">

                                                    {formatResolutionReason(
                                                        notification.resolution_reason
                                                    )}

                                                </p>

                                                <p className="text-xs text-gray-500">

                                                    Resolved {
                                                        formatNotificationTime(
                                                            notification.resolved_at
                                                        )
                                                    }

                                                </p>

                                            </div>

                                        )}

                                        {notification.read_at && (

                                            <p className="text-xs text-gray-400 mt-2">

                                                Read {
                                                    formatNotificationTime(
                                                        notification.read_at
                                                    )
                                                }

                                            </p>

                                        )}

                                        {unread && (

                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() =>
                                                    void readOne(notification)
                                                }
                                                className="text-xs text-primary font-semibold mt-3 disabled:opacity-40"
                                            >

                                                Mark as read

                                            </button>

                                        )}

                                    </div>

                                </div>

                            </article>

                        )
                    })}

                </div>

            )}

            <p className="text-xs text-gray-400 leading-relaxed">

                Showing up to 50 recent notifications in the selected filter.
                Obsolete reminders are resolved automatically.
                Check your current meal status before taking action.

            </p>

        </section>
    )
}

export default function NotificationCentre() {

    const { user } = useAuth()

    if (!user?.id) return null

    return (

        <NotificationCentreContent
            key={user.id}
            userId={user.id}
        />

    )
}