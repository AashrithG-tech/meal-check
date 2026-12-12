import {
    useEffect,
    useId,
    useRef,
    useState,
} from 'react'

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

type ScannerStatus =
    | 'starting'
    | 'scanning'
    | 'verifying'
    | 'error'
    | 'uncertain'
    | 'success'

type QRScanner =
    import('html5-qrcode').Html5Qrcode


// Serialize camera operations across scanner mounts.

let cameraQueue: Promise<void> = Promise.resolve()

let scannerSequence = 0

function queueCameraOperation(
    operation: () => Promise<void>
): Promise<void> {

    const next = cameraQueue.then(
        operation,
        operation
    )

    cameraQueue = next.catch(() => {})

    return next

}


// Safely release any remaining video streams.

function releaseMediaStreams(
    container: HTMLElement
) {

    const videos =
        container.querySelectorAll('video')

    for (const video of videos) {

        const stream = video.srcObject

        if (
            stream &&
            typeof (stream as MediaStream).getTracks
            === 'function'
        ) {

            for (
                const track of
                (stream as MediaStream).getTracks()
                ) {

                track.stop()

            }

        }

        video.srcObject = null

    }

}


// Validate QR payload before contacting the server.

function parseQR(
    decodedText: string
): QRPayload | null {

    if (
        typeof decodedText !== 'string' ||
        decodedText.length > 512
    ) {

        return null

    }

    try {

        const payload = JSON.parse(decodedText)

        if (
            !payload ||
            payload.type !== 'mealcheck-attendance' ||
            payload.version !== 1 ||
            typeof payload.session_id !== 'string' ||
            typeof payload.token !== 'string' ||
            !/^[0-9a-f]{64}$/.test(payload.token)
        ) {

            return null

        }

        return payload as QRPayload

    } catch {

        return null

    }

}


// Return actionable camera errors.

function getCameraError(
    error: unknown
): string {

    const details = error as {
        name?: string
        message?: string
    } | null

    const description = [
        details?.name,
        details?.message,
        String(error),
    ].join(' ')

    if (
        /NotAllowedError|PermissionDenied|permission denied/i
            .test(description)
    ) {

        return (
            'Camera permission was denied. ' +
            'Allow camera access in your browser settings ' +
            'and restart the scanner.'
        )

    }

    if (
        /NotFoundError|DevicesNotFound|no camera/i
            .test(description)
    ) {

        return (
            'No available camera was found on this device.'
        )

    }

    if (
        /NotReadableError|TrackStartError|in use/i
            .test(description)
    ) {

        return (
            'Your camera may be in use by another application. ' +
            'Close other camera applications and try again.'
        )

    }

    if (!window.isSecureContext) {

        return (
            'Camera access requires HTTPS or localhost.'
        )

    }

    if (!navigator.mediaDevices?.getUserMedia) {

        return (
            'Camera access is not supported by this browser.'
        )

    }

    return (
        'Unable to start your camera. ' +
        'Check browser permissions and restart the scanner.'
    )

}


export default function MealQRScanner({
                                          sessionId,
                                          onSuccess,
                                          onCancel,
                                      }: Props) {

    const reactId = useId()

    const containerRef =
        useRef<HTMLDivElement | null>(null)

    const successCallback = useRef(onSuccess)

    const [status, setStatus] =
        useState<ScannerStatus>('starting')

    const [error, setError] = useState('')

    const [attempt, setAttempt] = useState(0)


    useEffect(() => {

        successCallback.current = onSuccess

    }, [onSuccess])


    useEffect(() => {

        const container = containerRef.current

        if (!container) return


        // Each scanner attempt owns an independent
        // container and processing state.

        let active = true

        let processing = false

        let started = false

        let scanner: QRScanner | null = null

        let cleanupPromise: Promise<void> | null = null


        const scannerId = [
            'mealcheck-scanner',
            reactId.replace(/[^a-zA-Z0-9_-]/g, ''),
            ++scannerSequence,
        ].join('-')


        const scannerElement =
            document.createElement('div')

        scannerElement.id = scannerId

        scannerElement.style.width = '100%'

        container.appendChild(scannerElement)


        setStatus('starting')

        setError('')


        // Camera cleanup must be idempotent.

        async function cleanupCamera() {

            if (cleanupPromise) {

                return cleanupPromise

            }

            cleanupPromise = (async () => {

                try {

                    if (scanner && started) {

                        await scanner.stop()

                    }

                } catch {

                    // Fall back to direct media cleanup.

                } finally {

                    started = false

                    releaseMediaStreams(scannerElement)

                    try {

                        scanner?.clear()

                    } catch {

                        // The scanner element may have
                        // already been detached.

                    }

                    releaseMediaStreams(scannerElement)

                    scannerElement.replaceChildren()

                    scannerElement.remove()

                    scanner = null

                }

            })()

            return cleanupPromise

        }


        // Verify exactly one valid QR per attempt.

        async function verifyQR(
            decodedText: string
        ) {

            if (
                !active ||
                !started ||
                processing
            ) {

                return

            }

            const payload = parseQR(decodedText)

            if (!payload) {

                setError(
                    'Invalid MealCheck QR. ' +
                    'Scan the code displayed at your mess entrance.'
                )

                return

            }

            if (payload.session_id !== sessionId) {

                setError(
                    'This QR belongs to a different meal session.'
                )

                return

            }


            // Acquire the lock synchronously before
            // beginning any asynchronous operations.

            processing = true

            setStatus('verifying')

            setError('')


            // Start verification immediately.
            // Camera cleanup proceeds independently.

            const verification = supabase.rpc(
                'check_in_with_qr',
                {
                    p_session_id: sessionId,
                    p_token: payload.token,
                }
            )

            void queueCameraOperation(
                cleanupCamera
            )

            try {

                const { error: rpcError } =
                    await verification

                if (!active) return


                if (rpcError) {

                    if (rpcError.code === '22023') {

                        setStatus('error')

                        setError(
                            'This QR has expired or is invalid. ' +
                            'Restart the scanner and scan the latest code.'
                        )

                        return

                    }

                    if (rpcError.code === '42501') {

                        setStatus('uncertain')

                        setError(
                            'You are not authorized to check in ' +
                            'for this meal. Return to your meal dashboard.'
                        )

                        return

                    }

                    if (rpcError.code === '55000') {

                        setStatus('uncertain')

                        setError(
                            'This meal is no longer available for attendance. ' +
                            'Return to your dashboard to refresh meal status.'
                        )

                        return

                    }

                    throw rpcError

                }

            } catch {

                if (!active) return


                // The server may have committed attendance
                // even if the response was interrupted.

                setStatus('uncertain')

                setError(
                    'Attendance could not be confirmed. ' +
                    'Return to your meal dashboard and refresh ' +
                    'your attendance status before trying again.'
                )

                return

            }


            if (!active) return

            setStatus('success')

            setError('')

            successCallback.current()

        }


        async function initializeScanner() {

            if (!active) {

                await cleanupCamera()

                return

            }

            try {

                if (!window.isSecureContext) {

                    throw new Error(
                        'Camera access requires HTTPS or localhost.'
                    )

                }

                if (
                    !navigator.mediaDevices?.getUserMedia
                ) {

                    throw new Error(
                        'Camera access is not supported.'
                    )

                }


                // Retain lazy loading of the camera library.

                const {
                    Html5Qrcode,
                    Html5QrcodeSupportedFormats,
                } = await import('html5-qrcode')


                if (!active) {

                    await cleanupCamera()

                    return

                }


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

                            const size = Math.max(
                                1,
                                Math.floor(
                                    Math.min(
                                        width,
                                        height
                                    ) * 0.75
                                )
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

                        // Ignore normal unsuccessful
                        // camera scan frames.

                    }

                )


                started = true


                // Navigation may have occurred while
                // awaiting camera permission.

                if (!active) {

                    await cleanupCamera()

                    return

                }


                setStatus('scanning')

            } catch (cameraError) {

                await cleanupCamera()

                if (!active) return

                setStatus('error')

                setError(
                    getCameraError(cameraError)
                )

            }

        }


        // Serialize startup with previous cleanup.

        const timer = window.setTimeout(() => {

            void queueCameraOperation(
                initializeScanner
            )

        }, 100)


        return () => {

            active = false

            window.clearTimeout(timer)


            // Release attached streams immediately.
            // Serialized cleanup also handles a camera
            // that finishes starting after unmount.

            releaseMediaStreams(scannerElement)

            void queueCameraOperation(
                cleanupCamera
            )

        }

    }, [sessionId, reactId, attempt])


    const loading = status === 'starting'

    const verifying = status === 'verifying'

    const scanning = status === 'scanning'

    const canRestart =
        status === 'error' ||
        status === 'scanning'


    function restartScanner() {

        if (!canRestart) return

        setError('')

        setStatus('starting')

        setAttempt(previous => previous + 1)

    }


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

                <div
                    role="status"
                    className="flex items-center justify-center gap-2 py-4 text-sm text-gray-500"
                >

                    <Loader2
                        size={20}
                        className="animate-spin text-primary"
                    />

                    Starting camera...

                </div>

            )}


            <div
                ref={containerRef}
                className="w-full overflow-hidden rounded-xl bg-gray-100"
            />


            {scanning && (

                <div
                    role="status"
                    className="flex items-center justify-center gap-2 text-xs text-green-700"
                >

                    <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />

                    Camera active — position the QR inside the frame

                </div>

            )}


            {verifying && (

                <div
                    role="status"
                    className="bg-green-50 text-green-700 rounded-xl p-5 text-center"
                >

                    <Loader2 className="animate-spin mx-auto mb-3" />

                    <p className="font-semibold">

                        Verifying attendance...

                    </p>

                    <p className="text-xs mt-2">

                        Please do not close this page.

                    </p>

                </div>

            )}


            {status === 'success' && (

                <div
                    role="status"
                    className="bg-green-50 text-green-700 rounded-xl p-5 text-center"
                >

                    <ShieldCheck
                        size={32}
                        className="mx-auto mb-3"
                    />

                    <p className="font-semibold">

                        Attendance verified successfully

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


                    {canRestart && (

                        <button
                            type="button"
                            onClick={restartScanner}
                            className="bg-white rounded-lg p-3 w-full font-semibold text-sm border border-red-200 flex items-center justify-center gap-2"
                        >

                            <Camera size={18} />

                            Restart Scanner

                        </button>

                    )}


                    {status === 'uncertain' && (

                        <button
                            type="button"
                            onClick={onCancel}
                            className="bg-white rounded-lg p-3 w-full font-semibold text-sm border border-red-200"
                        >

                            Close Scanner

                        </button>

                    )}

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