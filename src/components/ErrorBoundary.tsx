import { Component } from 'react'

import type {
    ReactNode,
    ErrorInfo,
} from 'react'

import {
    AlertTriangle,
    RefreshCw,
    Home,
} from 'lucide-react'

interface Props {
    children: ReactNode
}

interface State {
    hasError: boolean
}

export default class ErrorBoundary
    extends Component<Props, State> {

    state: State = {
        hasError: false,
    }

    static getDerivedStateFromError(): State {

        return {
            hasError: true,
        }

    }

    componentDidCatch(
        error: Error,
        errorInfo: ErrorInfo
    ) {

        console.error(
            'MealCheck application error:',
            error,
            errorInfo.componentStack
        )

    }

    render() {

        if (!this.state.hasError) {
            return this.props.children
        }

        return (

            <main className="min-h-screen bg-background flex items-center justify-center p-6">

                <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 shadow-sm p-8 text-center">

                    <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto mb-6">

                        <AlertTriangle size={32} />

                    </div>

                    <h1 className="text-2xl font-bold text-gray-900">

                        Something went wrong

                    </h1>

                    <p className="text-sm text-gray-500 leading-relaxed mt-3">

                        MealCheck couldn't load this page.
                        This may be caused by a temporary connection
                        issue or a recent application update.

                    </p>

                    <div className="space-y-3 mt-8">

                        <button
                            type="button"
                            onClick={() =>
                                window.location.reload()
                            }
                            className="w-full bg-primary text-white rounded-xl py-3 px-4 font-semibold flex items-center justify-center gap-2"
                        >

                            <RefreshCw size={18} />

                            Reload MealCheck

                        </button>

                        <button
                            type="button"
                            onClick={() =>
                                window.location.replace('/')
                            }
                            className="w-full border border-gray-200 text-gray-700 rounded-xl py-3 px-4 font-semibold flex items-center justify-center gap-2"
                        >

                            <Home size={18} />

                            Return to home

                        </button>

                    </div>

                    <p className="text-xs text-gray-400 mt-6">

                        If the issue continues, please contact
                        your hostel administrator.

                    </p>

                </div>

            </main>

        )

    }

}