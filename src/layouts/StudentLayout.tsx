import { Outlet } from 'react-router-dom'
import BottomNav from '../components/BottomNav'

export default function StudentLayout() {
    return (
        <div className="min-h-screen pb-24">
            <Outlet />
            <BottomNav />
        </div>
    )
}