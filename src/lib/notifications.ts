import { supabase } from './supabase'

export type NotificationType =
    | 'declaration_reminder'
    | 'declaration_closed'
    | 'attendance_reminder'
    | 'feedback_reminder'
    | 'menu_announcement'
    | 'low_response_coverage'
    | 'preparation_summary'
    | 'waste_record_reminder'
    | 'system'

export type NotificationPriority =
    | 'low'
    | 'normal'
    | 'high'

export interface MealNotification {
    id: string
    hostel_id: string
    session_id: string | null
    notification_type: NotificationType
    title: string
    message: string
    priority: NotificationPriority
    read_at: string | null
    created_at: string
}

export async function fetchNotifications(
    unreadOnly = false,
    limit = 50
): Promise<MealNotification[]> {

    const { data, error } = await supabase.rpc(
        'get_my_notifications',
        {
            p_limit: limit,
            p_unread_only: unreadOnly,
        }
    )

    if (error) throw error

    return (data ?? []) as MealNotification[]
}

export async function fetchUnreadNotificationCount():
    Promise<number> {

    const { data, error } = await supabase.rpc(
        'get_unread_notification_count'
    )

    if (error) throw error

    return Number(data ?? 0)
}

export async function markNotificationRead(
    notificationId: string
): Promise<boolean> {

    const { data, error } = await supabase.rpc(
        'mark_notification_read',
        {
            p_notification_id: notificationId,
        }
    )

    if (error) throw error

    return data === true
}

export async function markAllNotificationsRead():
    Promise<number> {

    const { data, error } = await supabase.rpc(
        'mark_all_notifications_read'
    )

    if (error) throw error

    return Number(data ?? 0)
}

export function formatNotificationTime(
    value: string
): string {

    const timestamp = new Date(value).getTime()

    if (!Number.isFinite(timestamp)) {
        return 'Unknown time'
    }

    const minutes = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 60000)
    )

    if (minutes < 1) return 'Just now'

    if (minutes < 60) {
        return `${minutes} min ago`
    }

    const hours = Math.floor(minutes / 60)

    if (hours < 24) {
        return `${hours} hr ago`
    }

    return new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).format(new Date(timestamp))
}