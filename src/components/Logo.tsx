import { Utensils } from 'lucide-react'

interface LogoProps {
    size?: 'sm' | 'md' | 'lg'
}

export default function Logo({ size = 'md' }: LogoProps) {
    const sizes = {
        sm: 'w-10 h-10',
        md: 'w-14 h-14',
        lg: 'w-20 h-20',
    }

    const iconSizes = {
        sm: 20,
        md: 28,
        lg: 36,
    }

    return (
        <div
            className={`${sizes[size]} bg-primary rounded-2xl
            flex items-center justify-center shadow-sm`}
        >
            <Utensils
                size={iconSizes[size]}
                className="text-white"
            />
        </div>
    )
}