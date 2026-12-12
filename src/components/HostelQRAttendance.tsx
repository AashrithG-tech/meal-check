import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'

import {
    QrCode,
    Loader2,
    ShieldCheck,
    AlertCircle,
    Play,
    Square,
    Clock,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

interface Props {
    hostelId: string
}

interface MealSession {
    session_id: string
    meal_id: string
    meal_date: string
    phase: string
    attendance_open: boolean
    roster_status:
        | 'captured'
        | 'legacy_unknown'
        | 'late_unavailable'
}

interface AttendanceToken {
    session_id: string
    token: string
    expires_at: string
    server_time: string
}

interface ActiveQR {
    payload: string
    deadline: number
}

export default function HostelQRAttendance({
                                               hostelId,
                                           }: Props) {

    const [sessions, setSessions] =
        useState<MealSession[]>([])

    const [selectedSession, setSelectedSession] =
        useState('')

    const [running, setRunning] = useState(false)
    const [loading, setLoading] = useState(true)

    const [qr, setQR] = useState<ActiveQR | null>(null)
    const [remaining, setRemaining] = useState(0)

    const [scheduleError, setScheduleError] = useState('')
    const [tokenError, setTokenError] = useState('')

    const openSessions = sessions.filter(
        session =>
            session.attendance_open &&
            session.phase !== 'closed' &&
            session.roster_status === 'captured'
    )

    const sessionId =
        running
            ? selectedSession
            : openSessions.some(
                session =>
                    session.session_id === selectedSession
            )
                ? selectedSession
                : openSessions[0]?.session_id ?? ''

    const selected = openSessions.find(
        session => session.session_id === sessionId
    )

    const canGenerate =
        Boolean(selected) && !scheduleError

    const unavailableSessions = sessions.filter(
        session =>
            session.attendance_open &&
            session.phase !== 'closed' &&
            session.roster_status !== 'captured'
    )


    // Keep meal session availability synchronized.

    useEffect(() => {

        let active = true
        let timer: ReturnType<typeof setTimeout>

        async function loadSessions() {

            try {

                const { data, error } = await supabase.rpc(
                    'get_hostel_meal_state',
                    {
                        p_hostel_id: hostelId,
                    }
                )

                if (error) throw error

                if (!active) return

                const rows = (data ?? []) as MealSession[]

                const ids = rows.map(
                    row => row.session_id
                )

                if (ids.length === 0) {

                    setSessions([])
                    setScheduleError('')
                    return

                }

                const {
                    data: rosterRows,
                    error: rosterError,
                } = await supabase
                    .from('hostel_meal_sessions')
                    .select('id, roster_status')
                    .eq('hostel_id', hostelId)
                    .in('id', ids)

                if (rosterError) throw rosterError

                if (!active) return

                if (
                    !rosterRows ||
                    rosterRows.length !== ids.length
                ) {

                    throw new Error(
                        'Unable to verify QR roster integrity'
                    )

                }

                const rosterMap = new Map(
                    rosterRows.map(row => [
                        row.id,
                        row.roster_status,
                    ])
                )

                setSessions(
                    rows.map(row => {

                        const status =
                            rosterMap.get(row.session_id)

                        if (
                            status !== 'captured' &&
                            status !== 'legacy_unknown' &&
                            status !== 'late_unavailable'
                        ) {

                            throw new Error(
                                'Invalid roster status'
                            )

                        }

                        return {
                            ...row,
                            roster_status: status,
                        }

                    })
                )
                setScheduleError('')

            } catch {

                if (!active) return

                setSessions([])
                setScheduleError(
                    'Unable to verify meal attendance availability.'
                )

            } finally {

                if (active) {
                    setLoading(false)
                    timer = setTimeout(loadSessions, 10000)
                }

            }
        }

        void loadSessions()

        return () => {
            active = false
            clearTimeout(timer)
        }

    }, [hostelId])

    // Stop QR generation if the meal closes.

    useEffect(() => {

        if (running && !canGenerate) {
            setRunning(false)
            setQR(null)
            setRemaining(0)
        }

    }, [running, canGenerate])

    // Generate and automatically rotate QR tokens.

    useEffect(() => {

        setQR(null)
        setRemaining(0)

        if (!running || !sessionId || !canGenerate) return

        let active = true
        let timer: ReturnType<typeof setTimeout>

        async function generateToken() {

            const requestStarted = performance.now()

            try {

                const { data, error } = await supabase.rpc(
                    'generate_attendance_token',
                    {
                        p_session_id: sessionId,
                    }
                )

                if (error) throw error

                if (!active) return

                const result = data as AttendanceToken

                if (
                    !result ||
                    result.session_id !== sessionId ||
                    !/^[0-9a-f]{64}$/.test(result.token)
                ) {
                    throw new Error('Invalid token response')
                }

                const validity =
                    Date.parse(result.expires_at) -
                    Date.parse(result.server_time)

                const deadline =
                    requestStarted + validity

                const timeLeft =
                    deadline - performance.now()

                if (
                    !Number.isFinite(validity) ||
                    validity <= 0 ||
                    validity > 30000 ||
                    timeLeft <= 0
                ) {
                    throw new Error('Invalid or expired token')
                }

                const payload = JSON.stringify({
                    type: 'mealcheck-attendance',
                    version: 1,
                    session_id: result.session_id,
                    token: result.token,
                })

                setQR({
                    payload,
                    deadline,
                })

                setRemaining(Math.ceil(timeLeft / 1000))
                setTokenError('')

                // Rotate approximately five seconds
                // before the current token expires.

                timer = setTimeout(
                    generateToken,
                    Math.max(1000, timeLeft - 5000)
                )

            } catch {

                if (!active) return

                setQR(null)
                setRemaining(0)
                setRunning(false)

                setTokenError(
                    'QR generation failed. Verify that attendance is open and try again.'
                )

            }
        }

        void generateToken()

        return () => {
            active = false
            clearTimeout(timer)
        }

    }, [running, sessionId, canGenerate])

    // Countdown using monotonic browser time.

    useEffect(() => {

        if (!qr) return

        function tick() {

            if (!qr) return

            const seconds = Math.max(
                0,
                Math.ceil(
                    (qr.deadline - performance.now()) / 1000
                )
            )

            setRemaining(seconds)

        }

        tick()

        const timer = setInterval(tick, 250)

        return () => clearInterval(timer)

    }, [qr])

    function startQR() {

        if (!selected || running) return

        setSelectedSession(selected.session_id)
        setTokenError('')
        setRunning(true)

    }

    function stopQR() {

        setRunning(false)
        setQR(null)
        setRemaining(0)
        setTokenError('')

    }

    const displayQR =
        running &&
        canGenerate &&
        qr &&
        remaining > 0 &&
        performance.now() < qr.deadline

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-5">

            <div className="flex items-center gap-3">

                <div className="bg-green-50 text-primary rounded-xl p-3">
                    <QrCode size={24} />
                </div>

                <div>

                    <h2 className="text-xl font-bold">
                        Mess Hall QR Attendance
                    </h2>

                    <p className="text-sm text-gray-500 mt-1">
                        Generate short-lived attendance QR codes.
                    </p>

                </div>

            </div>

            {!loading &&
                !scheduleError &&
                unavailableSessions.length > 0 && (

                <div
                    role="alert"
                    className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800"
                >

                    <p className="font-semibold">

                        QR attendance unavailable

                    </p>

                    <p className="mt-2 leading-relaxed">

                        The following meals do not have a verified
                        student roster. QR attendance is disabled
                        to protect historical accuracy.

                    </p>

                    <p className="font-medium capitalize mt-2">

                        {unavailableSessions.map(
                            session => session.meal_id
                        ).join(', ')}

                    </p>

                </div>

            )}

            {loading ? (

                <div className="py-8 text-center">

                    <Loader2
                        className="animate-spin text-primary mx-auto"
                    />

                    <p className="text-sm text-gray-500 mt-3">
                        Checking meal availability...
                    </p>

                </div>

            ) : scheduleError ? (

                <div className="bg-red-50 text-red-700 rounded-xl p-4 text-sm">
                    {scheduleError}
                </div>

            ) : openSessions.length === 0 ? (

                <div className="bg-gray-50 rounded-xl p-6 text-center">

                    <Clock
                        size={32}
                        className="mx-auto text-gray-400 mb-3"
                    />

                    <p className="font-semibold">
                        No active attendance window
                    </p>

                    <p className="text-sm text-gray-500 mt-2">
                        QR generation becomes available when
                        meal service begins.
                    </p>

                </div>

            ) : (

                <>

                    <label className="block">

                        <span className="text-sm font-medium">
                            Active meal session
                        </span>

                        <select
                            value={sessionId}
                            disabled={running}
                            onChange={event => {
                                setSelectedSession(event.target.value)
                                setTokenError('')
                            }}
                            className="w-full border border-gray-200 bg-gray-50 rounded-xl p-3 mt-2 capitalize"
                        >

                            {!selected && (
                                <option value={sessionId} disabled>
                                    Select an active meal
                                </option>
                            )}

                            {openSessions.map(session => (

                                <option
                                    key={session.session_id}
                                    value={session.session_id}
                                >
                                    {session.meal_id} — {session.meal_date}
                                </option>

                            ))}

                        </select>

                    </label>

                    {displayQR && qr ? (

                        <div className="bg-green-50 border border-green-100 rounded-2xl p-6 text-center space-y-4">

                            <div className="flex justify-center items-center gap-2 text-green-700 text-sm font-semibold">

                                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />

                                QR Attendance Active

                            </div>

                            <h3 className="text-xl font-bold capitalize">
                                Scan for {selected?.meal_id}
                            </h3>

                            <div className="bg-white p-4 rounded-2xl inline-block shadow-sm">

                                <QRCodeSVG
                                    value={qr.payload}
                                    size={240}
                                    level="M"
                                    marginSize={4}
                                    style={{
                                        width: '100%',
                                        maxWidth: 240,
                                        height: 'auto',
                                    }}
                                />

                            </div>

                            <div>

                                <p className="text-sm text-gray-500">
                                    Current QR expires in
                                </p>

                                <p className="text-3xl font-bold text-green-700 mt-1">
                                    {remaining}s
                                </p>

                            </div>

                            <div className="h-2 bg-green-100 rounded-full overflow-hidden">

                                <div
                                    className="h-full bg-green-600 transition-all duration-300"
                                    style={{
                                        width: `${Math.min(100, remaining / 30 * 100)}%`,
                                    }}
                                />

                            </div>

                            <p className="text-xs text-gray-500">
                                The QR automatically rotates.
                                Students must use the MealCheck scanner.
                            </p>

                        </div>

                    ) : running ? (

                        <div className="bg-gray-50 rounded-xl p-10 text-center">

                            <Loader2
                                className="animate-spin mx-auto text-primary"
                            />

                            <p className="text-sm text-gray-500 mt-3">
                                Generating secure QR...
                            </p>

                        </div>

                    ) : (

                        <div className="bg-gray-50 rounded-xl p-8 text-center">

                            <QrCode
                                size={48}
                                className="mx-auto text-gray-400 mb-3"
                            />

                            <p className="font-semibold">
                                Ready to generate attendance QR
                            </p>

                        </div>

                    )}

                    {tokenError && (

                        <div
                            role="alert"
                            className="flex gap-2 bg-red-50 text-red-700 rounded-xl p-3 text-sm"
                        >

                            <AlertCircle
                                size={18}
                                className="shrink-0"
                            />

                            {tokenError}

                        </div>

                    )}

                    {running ? (

                        <button
                            type="button"
                            onClick={stopQR}
                            className="w-full bg-red-600 text-white font-semibold rounded-xl py-3 flex justify-center items-center gap-2"
                        >

                            <Square size={18} />
                            Stop QR Display

                        </button>

                    ) : (

                        <button
                            type="button"
                            onClick={startQR}
                            disabled={!canGenerate}
                            className="w-full bg-primary text-white font-semibold rounded-xl py-3 flex justify-center items-center gap-2 disabled:opacity-40"
                        >

                            <Play size={18} />
                            Start QR Attendance

                        </button>

                    )}

                </>

            )}

            <div className="flex items-start gap-2 bg-gray-50 rounded-xl p-3">

                <ShieldCheck
                    size={20}
                    className="text-primary shrink-0"
                />

                <p className="text-xs text-gray-500 leading-relaxed">

                    Tokens expire within 30 seconds and are
                    validated by the server. Stopping the display
                    prevents further rotation but does not
                    immediately revoke an issued token.

                </p>

            </div>

        </section>
    )
}