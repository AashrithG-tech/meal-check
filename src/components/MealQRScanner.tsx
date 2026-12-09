import { useEffect, useId, useRef, useState } from 'react'

import {
    Camera,
    Loader2,
    AlertCircle,
    ShieldCheck,
    X,
    ScanLine,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

interface Props {
    sessionId: string
    onSuccess: () => void
    onCancel: () => void
}

interface QRPayload {
    type: string
    version: number
    session_id: string
    token: string
}

export default function MealQRScanner({
                                          sessionId,
                                          onSuccess,
                                          onCancel,
                                      }: Props) {

    const reactId = useId()

    const scannerId =
        `mealcheck-scanner-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`

    const [loading, setLoading] = useState(true)
    const [verifying, setVerifying] = useState(false)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)

    const processing = useRef(false)

    const successCallback = useRef(onSuccess)

    useEffect(() => {
        successCallback.current = onSuccess
    }, [onSuccess])

    useEffect(() => {

        let active = true

        let scanner:
            import('html5-qrcode').Html5Qrcode | null = null

        let started = false

        processing.current = false

        setLoading(true)
        setVerifying(false)
        setError('')

        async function stopScanner() {

            if (!scanner) return

            try {

                if (started) {
                    await scanner.stop()
                    started = false
                }

                scanner.clear()

            } catch {
                // The scanner may already have stopped.
            }
        }

        async function verifyQR(decodedText: string) {

            if (!active || processing.current) return

            let payload: QRPayload

            try {

                if (decodedText.length > 512) {
                    throw new Error('Invalid QR')
                }

                payload = JSON.parse(decodedText)

                if (
                    !payload ||
                    payload.type !== 'mealcheck-attendance' ||
                    payload.version !== 1 ||
                    typeof payload.session_id !== 'string' ||
                    typeof payload.token !== 'string' ||
                    !/^[0-9a-f]{64}$/.test(payload.token)
                ) {
                    throw new Error('Invalid QR')
                }

            } catch {

                setError(
                    'Invalid MealCheck QR. Scan the code displayed at your mess entrance.'
                )

                return
            }

            if (payload.session_id !== sessionId) {

                setError(
                    'This QR belongs to a different meal session.'
                )

                return
            }

            processing.current = true

            setVerifying(true)
            setError('')

            await stopScanner()

            if (!active) return

            try {

                const { error: rpcError } =
                    await supabase.rpc(
                        'check_in_with_qr',
                        {
                            p_session_id: sessionId,
                            p_token: payload.token,
                        }
                    )

                if (rpcError) throw rpcError

                if (!active) return

                setVerifying(false)

                successCallback.current()

            } catch (error) {

                if (!active) return

                const details = error as {
                    code?: string
                    message?: string
                }

                if (details.code === '22023') {

                    setError(
                        'This QR has expired or is invalid. Scan the latest code.'
                    )

                } else if (details.code === '42501') {

                    setError(
                        'You are not authorized to check in for this meal.'
                    )

                } else {

                    setError(
                        'Attendance could not be confirmed. Refresh your meal status before retrying.'
                    )

                }

                setVerifying(false)

            }
        }

        async function initializeScanner() {

            try {

                if (!window.isSecureContext) {

                    throw new Error(
                        'Camera access requires HTTPS or localhost.'
                    )
                }

                if (!navigator.mediaDevices?.getUserMedia) {

                    throw new Error(
                        'Camera access is not supported by this browser.'
                    )
                }

                // Load the camera library only when needed.

                const { Html5Qrcode, Html5QrcodeSupportedFormats } =
                    await import('html5-qrcode')

                if (!active) return

                scanner = new Html5Qrcode(
                    scannerId,
                    {
                        formatsToSupport: [
                            Html5QrcodeSupportedFormats.QR_CODE,
                        ],
                        verbose: false,
                    }
                )

                await scanner.start(
                    {
                        facingMode: 'environment',
                    },
                    {
                        fps: 10,

                        qrbox: (width, height) => {

                            const size = Math.floor(
                                Math.min(width, height) * 0.75
                            )

                            return {
                                width: size,
                                height: size,
                            }
                        },

                        aspectRatio: 1,
                    },
                    decodedText => {
                        void verifyQR(decodedText)
                    },
                    () => {
                        // Normal unsuccessful scan frames
                        // do not require an error message.
                    }
                )

                started = true

                if (!active) {
                    await stopScanner()
                    return
                }

                setLoading(false)

            } catch {

                await stopScanner()

                if (!active) return

                setLoading(false)

                setError(
                    'Unable to start your camera. Allow camera access and use HTTPS or localhost.'
                )
            }
        }

        // Defer startup until after the scanner container
        // has been mounted.

        const timer = setTimeout(
            () => void initializeScanner(),
            100
        )

        return () => {

            active = false

            clearTimeout(timer)

            void stopScanner()

        }

    }, [sessionId, scannerId, attempt])

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-5">

            <div className="flex items-center justify-between">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary p-3 rounded-xl">
                        <ScanLine size={24} />
                    </div>

                    <div>

                        <h2 className="font-bold text-lg">
                            Scan Attendance QR
                        </h2>

                        <p className="text-xs text-gray-500 mt-1">
                            Scan the live QR at your mess.
                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    onClick={onCancel}
                    disabled={verifying}
                    aria-label="Close scanner"
                    className="p-2 rounded-lg bg-gray-100 disabled:opacity-40"
                >
                    <X size={20} />
                </button>

            </div>

            {loading && (

                <div className="flex items-center justify-center gap-2 py-4 text-sm text-gray-500">

                    <Loader2
                        size={20}
                        className="animate-spin text-primary"
                    />

                    Starting camera...

                </div>

            )}

            <div
                id={scannerId}
                className="w-full overflow-hidden rounded-xl bg-gray-100"
            />

            {verifying && (

                <div className="bg-green-50 text-green-700 rounded-xl p-5 text-center">

                    <Loader2
                        className="animate-spin mx-auto mb-3"
                    />

                    <p className="font-semibold">
                        Verifying attendance...
                    </p>

                    <p className="text-xs mt-2">
                        Please do not close this page.
                    </p>

                </div>

            )}

            {error && (

                <div
                    role="alert"
                    className="bg-red-50 text-red-700 rounded-xl p-4 space-y-3"
                >

                    <div className="flex items-start gap-2 text-sm">

                        <AlertCircle
                            size={20}
                            className="shrink-0"
                        />

                        {error}

                    </div>

                    <button
                        type="button"
                        disabled={verifying || loading}
                        onClick={() =>
                            setAttempt(previous => previous + 1)
                        }
                        className="bg-white rounded-lg p-3 w-full font-semibold text-sm border border-red-200 flex items-center justify-center gap-2 disabled:opacity-40"
                    >

                        <Camera size={18} />

                        Restart Scanner

                    </button>

                </div>

            )}

            <div className="flex items-start gap-2 bg-green-50 rounded-xl p-4">

                <ShieldCheck
                    size={20}
                    className="text-primary shrink-0"
                />

                <p className="text-xs text-gray-600 leading-relaxed">

                    Your attendance is recorded only after
                    server verification. QR codes expire
                    within 30 seconds.

                </p>

            </div>

        </section>
    )
}