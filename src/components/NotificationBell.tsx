import { Bell } from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import useUnreadNotifications
    from '../hooks/useUnreadNotifications'

export default function NotificationBell() {

    const navigate = useNavigate()

    const unreadCount =
        useUnreadNotifications()

    const hasUnread =
        unreadCount !== null &&
        unreadCount > 0

    return (

        <button
            type="button"
            onClick={() =>
                navigate('/student/notifications')
            }
            aria-label={
                hasUnread
                    ? `Notifications, ${unreadCount} unread`
                    : 'Open notifications'
            }
            className="relative w-11 h-11 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-gray-600 hover:text-primary transition-colors cursor-pointer"
        >

            <Bell size={22} />

            {hasUnread && (

                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">

                    {unreadCount > 99
                        ? '99+'
                        : unreadCount}

                </span>

            )}

        </button>

    )
}
