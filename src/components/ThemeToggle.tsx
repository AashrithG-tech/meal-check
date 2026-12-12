import { useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import '../styles/theme.css'

type Theme = 'light' | 'dark'

const STORAGE_KEY = 'mealcheck-theme'
const THEME_EVENT = 'mealcheck-theme-change'

function getSavedTheme(): Theme {

    try {
        return localStorage.getItem(STORAGE_KEY) === 'dark'
            ? 'dark'
            : 'light'
    } catch {
        return 'light'
    }

}

function getTheme(): Theme {

    return document.documentElement.dataset.theme === 'dark'
        ? 'dark'
        : 'light'

}

function applyTheme(theme: Theme) {

    document.documentElement.dataset.theme = theme

}

applyTheme(getSavedTheme())

function subscribe(callback: () => void) {

    function handleStorage(event: StorageEvent) {

        if (
            event.key === STORAGE_KEY ||
            event.key === null
        ) {
            applyTheme(getSavedTheme())
            callback()
        }

    }

    window.addEventListener(THEME_EVENT, callback)
    window.addEventListener('storage', handleStorage)

    return () => {

        window.removeEventListener(THEME_EVENT, callback)
        window.removeEventListener('storage', handleStorage)

    }

}

function toggleTheme() {

    const next: Theme =
        getTheme() === 'dark' ? 'light' : 'dark'

    applyTheme(next)

    try {
        localStorage.setItem(STORAGE_KEY, next)
    } catch {
        // Theme remains usable without persistent storage.
    }

    window.dispatchEvent(new Event(THEME_EVENT))

}

export default function ThemeToggle() {

    const theme = useSyncExternalStore(
        subscribe,
        getTheme
    )

    const dark = theme === 'dark'

    return (

        <button
            type="button"
            onClick={toggleTheme}
            aria-label={
                dark
                    ? 'Switch to light mode'
                    : 'Switch to dark mode'
            }
            aria-pressed={dark}
            title={
                dark
                    ? 'Switch to light mode'
                    : 'Switch to dark mode'
            }
            className="mealcheck-theme-toggle"
        >

            {dark
                ? <Sun size={21} />
                : <Moon size={21} />}

        </button>

    )

}
