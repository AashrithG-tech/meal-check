import {
    LayoutGrid,
    QrCode,
    History,
    Star,
    UserRound,
} from 'lucide-react'

import { NavLink } from 'react-router-dom'

const links = [
    {
        name: 'Schedule',
        path: '/student',
        Icon: LayoutGrid,
    },
    {
        name: 'Check-In',
        path: '/student/check-in',
        Icon: QrCode,
    },
    {
        name: 'History',
        path: '/student/history',
        Icon: History,
    },
    {
        name: 'Feedback',
        path: '/student/feedback',
        Icon: Star,
    },
    {
        name: 'Profile',
        path: '/student/profile',
        Icon: UserRound,
    },
]

export default function BottomNav() {
    return (
        <nav className="fixed bottom-0 left-0 right-0
        bg-white border-t border-gray-200 z-50">

            <div className="max-w-lg mx-auto grid grid-cols-5">

                {links.map(({ name, path, Icon }) => (
                    <NavLink
                        key={path}
                        to={path}
                        end
                        className={({ isActive }) =>
                            `flex flex-col items-center
                            justify-center gap-1 py-4
                            text-[11px] font-medium ${
                                isActive
                                    ? 'text-primary'
                                    : 'text-gray-400 hover:text-gray-700'
                            }`
                        }
                    >
                        <Icon size={22} />
                        {name}
                    </NavLink>
                ))}

            </div>
        </nav>
    )
}