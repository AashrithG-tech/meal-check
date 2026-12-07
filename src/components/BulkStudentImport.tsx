import { useRef, useState } from 'react'

import {
    Upload,
    Download,
    FileSpreadsheet,
    CheckCircle2,
    AlertCircle,
    Loader2,
    Users,
    X,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

import {
    parseStudentCSV,
    downloadStudentTemplate,
    downloadImportResults,
    MAX_IMPORT_ROWS,
} from '../lib/studentImport'

import type {
    StudentImportRow,
} from '../lib/studentImport'

interface Props {
    hostelId: string
    existingRegistrations: string[]
    disabled?: boolean
    onUpdated: () => void
}

const statusStyles: Record<string, string> = {

    ready: 'bg-blue-50 text-blue-700',

    invalid: 'bg-red-50 text-red-700',

    processing: 'bg-amber-50 text-amber-700',

    success: 'bg-green-50 text-green-700',

    failed: 'bg-red-50 text-red-700',

    unconfirmed: 'bg-amber-50 text-amber-700',

}

export default function BulkStudentImport({
                                              hostelId,
                                              existingRegistrations,
                                              disabled = false,
                                              onUpdated,
                                          }: Props) {

    const [expanded, setExpanded] = useState(false)

    const [rows, setRows] =
        useState<StudentImportRow[]>([])

    const [fileName, setFileName] = useState('')

    const [parsing, setParsing] = useState(false)
    const [importing, setImporting] = useState(false)

    const [completed, setCompleted] = useState(0)
    const [batchTotal, setBatchTotal] = useState(0)

    const [error, setError] = useState('')

    const [finished, setFinished] = useState(false)

    const inputRef = useRef<HTMLInputElement>(null)

    const busy = useRef(false)

    const readyCount = rows.filter(
        row => row.status === 'ready'
    ).length

    const invalidCount = rows.filter(
        row => row.status === 'invalid'
    ).length

    const successCount = rows.filter(
        row => row.status === 'success'
    ).length

    const failedCount = rows.filter(
        row => row.status === 'failed'
    ).length

    const unconfirmedCount = rows.filter(
        row => row.status === 'unconfirmed'
    ).length

    const progress = batchTotal > 0
        ? Math.round(completed / batchTotal * 100)
        : 0

    async function handleFile(file: File) {

        if (busy.current || disabled) return

        busy.current = true

        setParsing(true)
        setError('')
        setRows([])
        setFinished(false)
        setCompleted(0)
        setBatchTotal(0)
        setFileName(file.name)

        try {

            const parsedRows = await parseStudentCSV(
                file,
                existingRegistrations
            )

            setRows(parsedRows)

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : 'Unable to read CSV file.'
            )

        } finally {

            busy.current = false
            setParsing(false)

        }
    }

    function updateRow(
        rowNumber: number,
        changes: Partial<StudentImportRow>
    ) {

        setRows(previous =>
            previous.map(row =>
                row.rowNumber === rowNumber
                    ? {
                        ...row,
                        ...changes,
                    }
                    : row
            )
        )
    }

    function clearImport() {

        if (busy.current) return

        if (
            rows.length > 0 &&
            !window.confirm(
                'Clear the current CSV preview and import results?'
            )
        ) return

        setRows([])
        setFileName('')
        setError('')
        setFinished(false)
        setCompleted(0)
        setBatchTotal(0)

        if (inputRef.current) {
            inputRef.current.value = ''
        }
    }

    async function startImport() {

        if (
            busy.current ||
            disabled ||
            !hostelId ||
            readyCount === 0
        ) return

        const candidates = rows.filter(
            row => row.status === 'ready'
        )

        const confirmed = window.confirm(
            `Register ${candidates.length} valid students in the selected hostel? Invalid rows will be skipped. Setup emails will not be sent automatically.`
        )

        if (!confirmed) return

        busy.current = true

        setImporting(true)
        setFinished(false)
        setCompleted(0)
        setBatchTotal(candidates.length)
        setError('')

        let registered = 0
        let processed = 0

        try {

            const {
                data: { session: initialSession },
                error: authError,
            } = await supabase.auth.getSession()

            if (authError || !initialSession) {

                throw new Error(
                    'Your session has expired. Please sign in again.'
                )
            }

            const adminId = initialSession.user.id

            // Sequential processing avoids creating
            // a large number of simultaneous requests.

            for (const student of candidates) {

                const {
                    data: { session },
                    error: sessionError,
                } = await supabase.auth.getSession()

                if (
                    sessionError ||
                    !session ||
                    session.user.id !== adminId
                ) {

                    throw new Error(
                        'Administrator session changed. Import stopped. Remaining students were not processed.'
                    )
                }

                updateRow(student.rowNumber, {

                    status: 'processing',

                    message: 'Creating student account...',

                })

                let stopBatch = false

                try {

                    const {
                        data,
                        error: functionError,
                    } = await supabase.functions.invoke(
                        'provision-student',
                        {

                            body: {

                                name: student.name,

                                registration_number:
                                student.registration_number,

                                email: student.email,

                                hostel_id: hostelId,

                                room: student.room,

                                block: student.block,

                            },

                            headers: {

                                Authorization:
                                    `Bearer ${session.access_token}`,

                            },

                        }
                    )

                    if (functionError) {

                        const context = (
                            functionError as {
                                context?: Response
                            }
                        ).context

                        let message =
                            'Account creation could not be confirmed.'

                        let definitiveFailure = false

                        if (context instanceof Response) {

                            const status = context.status

                            const body = await context
                                .clone()
                                .json()
                                .catch(() => null)

                            if (Array.isArray(body?.errors)) {

                                const details = body.errors
                                    .map(
                                        (item: { message?: string }) =>
                                            item.message
                                    )
                                    .filter(Boolean)
                                    .join(' ')

                                if (details) {
                                    message = details
                                }

                            } else if (
                                typeof body?.message === 'string'
                            ) {

                                message = body.message

                            }

                            definitiveFailure = [
                                400,
                                401,
                                403,
                                409,
                                422,
                                429,
                            ].includes(status)

                            stopBatch = [
                                401,
                                403,
                                429,
                            ].includes(status)
                        }

                        updateRow(student.rowNumber, {

                            status: definitiveFailure
                                ? 'failed'
                                : 'unconfirmed',

                            message,

                        })

                        // Stop on uncertain outcomes to avoid
                        // accidentally creating more orphan accounts.

                        if (!definitiveFailure) {
                            stopBatch = true
                        }

                    } else if (
                        data?.success &&
                        typeof data?.student?.id === 'string'
                    ) {

                        registered++

                        updateRow(student.rowNumber, {

                            status: 'success',

                            studentId: data.student.id,

                            message:
                                'Account registered. Setup email not requested.',

                        })

                    } else {

                        updateRow(student.rowNumber, {

                            status: 'unconfirmed',

                            message:
                                'Unexpected server response. Verify the student directory before retrying.',

                        })

                        stopBatch = true

                    }

                } catch {

                    updateRow(student.rowNumber, {

                        status: 'unconfirmed',

                        message:
                            'Connection interrupted. Account creation may have completed. Check the directory before retrying.',

                    })

                    stopBatch = true

                }

                processed++

                setCompleted(processed)

                if (stopBatch) {

                    setError(
                        'Import paused because a server, authorization or uncertain account-creation error occurred. Review the results before continuing.'
                    )

                    break
                }

                // Small delay between registrations.

                await new Promise<void>(resolve =>

                    window.setTimeout(resolve, 300)

                )
            }

            setFinished(true)

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : 'Bulk registration was interrupted.'
            )

            setFinished(true)

        } finally {

            busy.current = false

            setImporting(false)

            if (registered > 0 || processed > 0) {
                onUpdated()
            }

        }
    }

    const summary = [

        {
            label: 'Total Records',
            value: rows.length,
            color: 'text-gray-800',
        },

        {
            label: 'Ready',
            value: readyCount,
            color: 'text-blue-600',
        },

        {
            label: 'Invalid',
            value: invalidCount,
            color: 'text-red-600',
        },

        {
            label: 'Registered',
            value: successCount,
            color: 'text-green-600',
        },

        {
            label: 'Failed',
            value: failedCount,
            color: 'text-red-600',
        },

        {
            label: 'Unconfirmed',
            value: unconfirmedCount,
            color: 'text-amber-600',
        },

    ]

    return (

        <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-5">

            {/* Header */}

            <div className="flex flex-wrap items-center justify-between gap-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary p-3 rounded-xl">

                        <FileSpreadsheet size={25} />

                    </div>

                    <div>

                        <h3 className="text-lg font-bold">

                            Bulk Student Registration

                        </h3>

                        <p className="text-sm text-gray-500 mt-1">

                            Import multiple students using a CSV file.

                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    disabled={
                        disabled ||
                        importing ||
                        parsing
                    }
                    onClick={() =>
                        setExpanded(previous => !previous)
                    }
                    className="bg-primary text-white rounded-xl px-4 py-3 text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
                >

                    {expanded
                        ? <X size={18} />
                        : <Upload size={18} />}

                    {expanded
                        ? 'Hide Import'
                        : 'Import CSV'}

                </button>

            </div>

            {expanded && (

                <>

                    <div className="bg-blue-50 rounded-xl p-4 text-sm text-blue-700 leading-relaxed">

                        Download the template, enter student
                        information and upload the completed file.
                        A maximum of {MAX_IMPORT_ROWS} students
                        can be registered per batch.

                        <br />

                        All accounts will belong to the
                        currently selected hostel.

                    </div>

                    {/* Download template */}

                    <button
                        type="button"
                        onClick={downloadStudentTemplate}
                        className="w-full border border-gray-200 rounded-xl py-3 px-4 text-sm font-semibold flex items-center justify-center gap-2 text-primary"
                    >

                        <Download size={18} />

                        Download CSV Template

                    </button>

                    {/* CSV file selection */}

                    <input
                        ref={inputRef}
                        type="file"
                        accept=".csv,text/csv"
                        hidden
                        disabled={
                            disabled ||
                            parsing ||
                            importing
                        }
                        onChange={event => {

                            const file =
                                event.target.files?.[0]

                            if (file) {
                                void handleFile(file)
                            }

                            event.target.value = ''

                        }}
                    />

                    <button
                        type="button"
                        disabled={
                            disabled ||
                            parsing ||
                            importing
                        }
                        onClick={() =>
                            inputRef.current?.click()
                        }
                        className="w-full border-2 border-dashed border-gray-300 rounded-2xl p-8 text-center hover:border-primary transition disabled:opacity-50"
                    >

                        {parsing ? (

                            <Loader2 className="w-10 h-10 text-primary animate-spin mx-auto" />

                        ) : (

                            <Upload className="w-10 h-10 text-primary mx-auto" />

                        )}

                        <p className="font-semibold mt-4">

                            {parsing
                                ? 'Validating CSV...'
                                : 'Select a CSV File'}

                        </p>

                        <p className="text-xs text-gray-500 mt-2">

                            CSV only · Maximum file size 1 MB

                        </p>

                        {fileName && (

                            <p className="text-sm text-primary mt-3 break-all">

                                {fileName}

                            </p>

                        )}

                    </button>

                    {error && (

                        <div
                            role="alert"
                            className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-700 flex gap-3"
                        >

                            <AlertCircle
                                size={20}
                                className="shrink-0"
                            />

                            <p className="text-sm">

                                {error}

                            </p>

                        </div>

                    )}

                    {rows.length > 0 && (

                        <>

                            {/* Import summary */}

                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">

                                {summary.map(item => (

                                    <div
                                        key={item.label}
                                        className="bg-gray-50 border border-gray-100 rounded-xl p-3"
                                    >

                                        <p className={`text-2xl font-bold ${item.color}`}>

                                            {item.value}

                                        </p>

                                        <p className="text-xs text-gray-500 mt-1">

                                            {item.label}

                                        </p>

                                    </div>

                                ))}

                            </div>

                            {/* Registration progress */}

                            {(importing || finished) && (

                                <div className="bg-gray-50 rounded-xl p-4">

                                    <div className="flex items-center justify-between gap-3">

                                        <p className="text-sm font-semibold">

                                            {importing
                                                ? 'Registering students...'
                                                : 'Import attempt finished'}

                                        </p>

                                        <p className="text-sm font-bold text-primary">

                                            {progress}%

                                        </p>

                                    </div>

                                    <div className="w-full h-3 bg-gray-200 rounded-full overflow-hidden mt-3">

                                        <div
                                            className="h-full bg-primary rounded-full transition-all duration-300"
                                            style={{
                                                width: `${progress}%`,
                                            }}
                                        />

                                    </div>

                                    <p className="text-xs text-gray-500 mt-2">

                                        {completed} of {batchTotal} selected records processed

                                    </p>

                                </div>

                            )}

                            {/* CSV preview table */}

                            <div>

                                <h4 className="font-bold mb-3">

                                    Student Preview & Results

                                </h4>

                                <div className="overflow-x-auto max-h-96 overflow-y-auto border border-gray-200 rounded-xl">

                                    <table className="w-full text-left text-sm min-w-[760px]">

                                        <thead className="sticky top-0 bg-gray-100 text-gray-600">

                                        <tr>

                                            <th className="p-3">#</th>

                                            <th className="p-3">Name</th>

                                            <th className="p-3">Registration</th>

                                            <th className="p-3">Email</th>

                                            <th className="p-3">Room</th>

                                            <th className="p-3">Block</th>

                                            <th className="p-3">Status</th>

                                        </tr>

                                        </thead>

                                        <tbody>

                                        {rows.map(row => (

                                            <tr
                                                key={row.rowNumber}
                                                className="border-t border-gray-100"
                                            >

                                                <td className="p-3">

                                                    {row.rowNumber}

                                                </td>

                                                <td className="p-3 min-w-36">

                                                    {row.name || '—'}

                                                </td>

                                                <td className="p-3">

                                                    {row.registration_number || '—'}

                                                </td>

                                                <td className="p-3">

                                                    {row.email || '—'}

                                                </td>

                                                <td className="p-3">

                                                    {row.room || '—'}

                                                </td>

                                                <td className="p-3">

                                                    {row.block || '—'}

                                                </td>

                                                <td className="p-3 min-w-48">

                                                        <span className={`inline-flex items-center gap-1 capitalize text-xs font-semibold rounded-full px-3 py-1 ${statusStyles[row.status]}`}>

                                                            {row.status === 'processing' && (

                                                                <Loader2
                                                                    size={13}
                                                                    className="animate-spin"
                                                                />

                                                            )}

                                                            {row.status}

                                                        </span>

                                                    {(row.errors.length > 0 || row.message) && (

                                                        <p className="text-xs text-gray-500 mt-2 leading-relaxed">

                                                            {row.errors.join(' ') ||
                                                                row.message}

                                                        </p>

                                                    )}

                                                </td>

                                            </tr>

                                        ))}

                                        </tbody>

                                    </table>

                                </div>

                            </div>

                            {invalidCount > 0 && (

                                <p className="text-sm text-amber-700">

                                    Invalid records will be skipped.
                                    Correct those records in the CSV
                                    before importing them separately.

                                </p>

                            )}

                            {finished && successCount > 0 && (

                                <div className="bg-green-50 rounded-xl p-4 flex gap-3 text-green-700">

                                    <CheckCircle2
                                        size={22}
                                        className="shrink-0"
                                    />

                                    <div>

                                        <p className="font-semibold text-sm">

                                            {successCount} student accounts registered.

                                        </p>

                                        <p className="text-xs mt-2">

                                            Send their password setup emails
                                            through the student directory.

                                        </p>

                                    </div>

                                </div>

                            )}

                            {/* Import actions */}

                            <div className="flex flex-wrap gap-3">

                                <button
                                    type="button"
                                    disabled={
                                        disabled ||
                                        importing ||
                                        parsing ||
                                        readyCount === 0 ||
                                        unconfirmedCount > 0 ||
                                        finished
                                    }
                                    onClick={() => void startImport()}
                                    className="bg-primary text-white rounded-xl px-5 py-3 text-sm font-semibold flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                                >

                                    {importing ? (

                                        <Loader2
                                            size={18}
                                            className="animate-spin"
                                        />

                                    ) : (

                                        <Users size={18} />

                                    )}

                                    {importing
                                        ? 'Registering...'
                                        : `Register ${readyCount} Students`}

                                </button>

                                <button
                                    type="button"
                                    disabled={importing || parsing}
                                    onClick={() =>
                                        downloadImportResults(rows)
                                    }
                                    className="border border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold flex items-center gap-2 disabled:opacity-40"
                                >

                                    <Download size={18} />

                                    Download Results

                                </button>

                                <button
                                    type="button"
                                    disabled={importing || parsing}
                                    onClick={clearImport}
                                    className="text-gray-500 border border-gray-200 rounded-xl px-4 py-3 text-sm font-medium disabled:opacity-40"
                                >

                                    Clear

                                </button>

                            </div>

                        </>

                    )}

                    <p className="text-xs text-gray-400 leading-relaxed">

                        Keep this page open during registration.
                        Accounts are processed individually.
                        Successful registrations are not rolled
                        back if another record fails.
                        Review uncertain results before retrying.
                        Exported results contain student information
                        and should be stored securely.

                    </p>

                </>

            )}

        </section>

    )
}