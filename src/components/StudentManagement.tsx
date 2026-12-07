import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import {
    Users,
    UserPlus,
    Search,
    RefreshCw,
    Loader2,
    CheckCircle2,
    AlertCircle,
    X,
} from 'lucide-react'

import { supabase } from '../lib/supabase'
import BulkStudentImport from './BulkStudentImport'
import StudentAccountActions from './StudentAccountActions'

interface Props {
    hostelId: string
    onUpdated: () => void
}

interface ManagedStudent {
    id: string
    name: string
    student_id: string | null
    institution_id: string
    hostel_id: string
    hostel_name: string
    room: string | null
    block: string | null
    is_active: boolean
    created_at: string
}

interface StudentForm {
    name: string
    registration_number: string
    email: string
    room: string
    block: string
}

const emptyForm: StudentForm = {
    name: '',
    registration_number: '',
    email: '',
    room: '',
    block: '',
}

const formFields: {
    key: keyof StudentForm
    label: string
    placeholder: string
    type: string
    required: boolean
    maxLength: number
}[] = [
    {
        key: 'name',
        label: 'Full Name',
        placeholder: 'Enter student name',
        type: 'text',
        required: true,
        maxLength: 150,
    },
    {
        key: 'registration_number',
        label: 'Registration Number',
        placeholder: 'e.g. 1MV24CS003',
        type: 'text',
        required: true,
        maxLength: 50,
    },
    {
        key: 'email',
        label: 'Email Address',
        placeholder: 'student@example.com',
        type: 'email',
        required: true,
        maxLength: 254,
    },
    {
        key: 'room',
        label: 'Room Number',
        placeholder: 'e.g. 301',
        type: 'text',
        required: false,
        maxLength: 50,
    },
    {
        key: 'block',
        label: 'Hostel Block',
        placeholder: 'e.g. B',
        type: 'text',
        required: false,
        maxLength: 100,
    },
]

export default function StudentManagement({
                                              hostelId,
                                              onUpdated,
                                          }: Props) {

    const [students, setStudents] =
        useState<ManagedStudent[]>([])

    const [form, setForm] =
        useState<StudentForm>({ ...emptyForm })

    const [showForm, setShowForm] = useState(false)

    const [search, setSearch] = useState('')

    const [statusFilter, setStatusFilter] =
        useState<'all' | 'active' | 'inactive'>('all')

    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)

    const [updatingStudent, setUpdatingStudent] =
        useState<string | null>(null)

    const [refreshKey, setRefreshKey] = useState(0)

    const [loadError, setLoadError] = useState('')
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const busy = useRef(false)

    // Retrieve students belonging to the selected hostel.

    useEffect(() => {

        let active = true

        setStudents([])
        setLoading(true)
        setLoadError('')

        async function loadStudents() {

            try {

                const { data, error } = await supabase.rpc(
                    'get_managed_students',
                    {
                        p_hostel_id: hostelId,
                    }
                )

                if (error) throw error

                if (!active) return

                setStudents(
                    (data ?? []) as ManagedStudent[]
                )

            } catch (error) {

                console.error(
                    'Student directory error:',
                    error
                )

                if (active) {
                    setLoadError(
                        'Unable to load the student directory.'
                    )
                }

            } finally {

                if (active) setLoading(false)

            }
        }

        void loadStudents()

        return () => {
            active = false
        }

    }, [hostelId, refreshKey])

    function updateField(
        field: keyof StudentForm,
        value: string
    ) {

        setForm(previous => ({
            ...previous,
            [field]: value,
        }))

        setError('')
    }

    function closeForm() {

        if (busy.current) return

        const hasData = Object.values(form).some(
            value => value.trim().length > 0
        )

        if (
            hasData &&
            !window.confirm('Discard the unsaved student details?')
        ) return

        setShowForm(false)
        setForm({ ...emptyForm })
        setError('')
    }

    // Register a new student through the secure Edge Function.

    async function registerStudent(
        event: FormEvent<HTMLFormElement>
    ) {

        event.preventDefault()

        if (busy.current || !hostelId) return

        const payload = {

            name: form.name.trim(),

            registration_number:
                form.registration_number.trim().toUpperCase(),

            email: form.email.trim().toLowerCase(),

            hostel_id: hostelId,

            room: form.room.trim() || null,

            block: form.block.trim() || null,

        }

        if (
            !payload.name ||
            !payload.registration_number ||
            !payload.email
        ) {

            setError(
                'Name, registration number and email are required.'
            )

            return
        }

        if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
                payload.email
            )
        ) {

            setError('Please enter a valid email address.')

            return
        }

        busy.current = true

        setSubmitting(true)
        setError('')
        setSuccess('')

        try {

            const {
                data: { session },
                error: sessionError,
            } = await supabase.auth.getSession()

            if (sessionError || !session) {

                throw new Error(
                    'Your session has expired. Please sign in again.'
                )
            }

            const { data, error: functionError } =
                await supabase.functions.invoke(
                    'provision-student',
                    {
                        body: payload,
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

                if (context instanceof Response) {

                    const response = await context
                        .clone()
                        .json()
                        .catch(() => null)

                    if (Array.isArray(response?.errors)) {

                        const messages = response.errors
                            .map(
                                (item: { message?: string }) =>
                                    item.message
                            )
                            .filter(Boolean)
                            .join(' ')

                        if (messages) {
                            throw new Error(messages)
                        }
                    }

                    if (response?.message) {
                        throw new Error(response.message)
                    }
                }

                throw new Error(
                    'Student registration could not be confirmed. Refresh the directory before retrying.'
                )
            }

            if (
                !data?.success ||
                !data?.student?.id
            ) {

                throw new Error(
                    data?.message ||
                    'Student registration could not be confirmed.'
                )
            }

            setSuccess(
                `${payload.name} registered successfully. Password setup invitation is still pending.`
            )

            setForm({ ...emptyForm })
            setShowForm(false)

            setRefreshKey(previous => previous + 1)

            onUpdated()

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : 'Unable to register student.'
            )

        } finally {

            busy.current = false

            setSubmitting(false)

        }
    }

    // Activate or deactivate a student account.

    async function changeStudentStatus(
        student: ManagedStudent
    ) {

        if (busy.current || loading || loadError) return

        if (student.hostel_id !== hostelId) return

        const nextStatus = !student.is_active

        const confirmed = window.confirm(
            nextStatus
                ? `Reactivate ${student.name}'s account?`
                : `Deactivate ${student.name}'s account? Their historical meal records will be preserved.`
        )

        if (!confirmed) return

        busy.current = true

        setUpdatingStudent(student.id)
        setError('')
        setSuccess('')

        try {

            const { error } = await supabase.rpc(
                'set_student_active',
                {
                    p_student_id: student.id,
                    p_is_active: nextStatus,
                }
            )

            if (error) throw error

            setStudents(previous =>
                previous.map(row =>
                    row.id === student.id
                        ? {
                            ...row,
                            is_active: nextStatus,
                        }
                        : row
                )
            )

            setSuccess(
                `${student.name}'s account has been ${
                    nextStatus
                        ? 'reactivated'
                        : 'deactivated'
                }.`
            )

            setRefreshKey(previous => previous + 1)

            onUpdated()

        } catch (error) {

            console.error(
                'Student status update error:',
                error
            )

            setError(
                'Unable to update student status. Please try again.'
            )

        } finally {

            busy.current = false

            setUpdatingStudent(null)

        }
    }

    const normalizedSearch = search.trim().toLowerCase()

    const filteredStudents = students.filter(student => {

        const matchesSearch = [

            student.name,

            student.student_id,

            student.room,

            student.block,

        ].some(value =>
            value?.toLowerCase().includes(normalizedSearch)
        )

        const matchesStatus =
            statusFilter === 'all' ||
            (
                statusFilter === 'active' &&
                student.is_active
            ) ||
            (
                statusFilter === 'inactive' &&
                !student.is_active
            )

        return matchesSearch && matchesStatus

    })

    const actionInProgress =
        submitting || updatingStudent !== null

    return (

        <section className="space-y-5">

            {/* Section heading */}

            <div className="flex flex-wrap items-center justify-between gap-4">

                <div className="flex items-center gap-3">

                    <div className="bg-green-50 text-primary p-3 rounded-xl">
                        <Users size={24} />
                    </div>

                    <div>

                        <h2 className="text-xl font-bold">
                            Student Management
                        </h2>

                        <p className="text-sm text-gray-500 mt-1">
                            Register and manage hostel residents.
                        </p>

                    </div>

                </div>

                <button
                    type="button"
                    disabled={actionInProgress}
                    onClick={() => {

                        setShowForm(true)
                        setError('')
                        setSuccess('')

                    }}
                    className="bg-primary text-white rounded-xl px-5 py-3 font-semibold text-sm flex items-center gap-2 disabled:opacity-50"
                >

                    <UserPlus size={19} />

                    Add Student

                </button>

            </div>

            {/* Feedback messages */}

            {error && (

                <div
                    role="alert"
                    className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex gap-3"
                >

                    <AlertCircle
                        size={20}
                        className="shrink-0"
                    />

                    <p className="text-sm">{error}</p>

                </div>

            )}

            {success && (

                <div
                    role="status"
                    className="bg-green-50 border border-green-200 text-green-700 rounded-xl p-4 flex gap-3"
                >

                    <CheckCircle2
                        size={20}
                        className="shrink-0"
                    />

                    <p className="text-sm">{success}</p>

                </div>

            )}

            {/* Student registration form */}

            {showForm && (

                <div className="bg-white border border-gray-200 rounded-2xl p-6">

                    <div className="flex items-start justify-between gap-4">

                        <div>

                            <h3 className="text-xl font-bold">
                                Register New Student
                            </h3>

                            <p className="text-sm text-gray-500 mt-2">
                                Create an account for a resident
                                of the selected hostel.
                            </p>

                        </div>

                        <button
                            type="button"
                            disabled={submitting}
                            onClick={closeForm}
                            aria-label="Close registration form"
                            className="text-gray-500 p-2"
                        >

                            <X size={21} />

                        </button>

                    </div>

                    <form
                        onSubmit={registerStudent}
                        className="mt-6 space-y-5"
                    >

                        <div className="grid md:grid-cols-2 gap-5">

                            {formFields.map(field => (

                                <label
                                    key={field.key}
                                    className="block"
                                >

                                    <span className="text-sm font-medium text-gray-700">

                                        {field.label}

                                        {field.required && (

                                            <span className="text-red-500">
                                                {' *'}
                                            </span>

                                        )}

                                    </span>

                                    <input
                                        type={field.type}
                                        required={field.required}
                                        disabled={submitting}
                                        maxLength={field.maxLength}
                                        value={form[field.key]}
                                        placeholder={field.placeholder}
                                        onChange={event =>
                                            updateField(
                                                field.key,
                                                event.target.value
                                            )
                                        }
                                        className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 mt-2 outline-none focus:border-primary"
                                    />

                                </label>

                            ))}

                        </div>

                        <div className="bg-blue-50 text-blue-700 rounded-xl p-4 text-sm leading-relaxed">

                            The student will create their own
                            password using a secure setup email.
                            Administrators do not choose or
                            store student passwords.

                        </div>

                        <div className="flex flex-wrap gap-3">

                            <button
                                type="submit"
                                disabled={actionInProgress}
                                className="bg-primary text-white rounded-xl px-5 py-3 font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                            >

                                {submitting ? (

                                    <Loader2
                                        size={18}
                                        className="animate-spin"
                                    />

                                ) : (

                                    <UserPlus size={18} />

                                )}

                                {submitting
                                    ? 'Registering Student...'
                                    : 'Register Student'}

                            </button>

                            <button
                                type="button"
                                disabled={submitting}
                                onClick={closeForm}
                                className="border border-gray-200 rounded-xl px-5 py-3 text-sm font-medium"
                            >
                                Cancel
                            </button>

                        </div>

                    </form>

                </div>

            )}

            
            <BulkStudentImport
                key={hostelId}
                hostelId={hostelId}
                existingRegistrations={
                    students
                        .map(student => student.student_id)
                        .filter(
                            (value): value is string =>
                                Boolean(value)
                        )
                }
                disabled={
                    actionInProgress ||
                    loading ||
                    Boolean(loadError)
                }
                onUpdated={() => {
                    setRefreshKey(previous => previous + 1)
                    onUpdated()
                }}
            />

{/* Student directory */}

            <div className="bg-white border border-gray-200 rounded-2xl p-5">

                <div className="flex items-center justify-between gap-3">

                    <div>

                        <h3 className="text-lg font-bold">
                            Student Directory
                        </h3>

                        <p className="text-xs text-gray-500 mt-1">

                            {loading || loadError
                                ? 'Selected hostel'
                                : `${students.length} students loaded`}

                        </p>

                    </div>

                    <button
                        type="button"
                        disabled={loading || actionInProgress}
                        onClick={() =>
                            setRefreshKey(previous => previous + 1)
                        }
                        aria-label="Refresh student directory"
                        className="border border-gray-200 rounded-xl p-3 text-primary disabled:opacity-50"
                    >

                        <RefreshCw
                            size={18}
                            className={loading ? 'animate-spin' : ''}
                        />

                    </button>

                </div>

                {/* Search and filters */}

                <div className="flex flex-col md:flex-row gap-3 mt-5">

                    <div className="relative flex-1">

                        <Search
                            size={19}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                        />

                        <input
                            type="search"
                            value={search}
                            onChange={event =>
                                setSearch(event.target.value)
                            }
                            placeholder="Search name, registration or room..."
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-3 text-sm outline-none focus:border-primary"
                        />

                    </div>

                    <select
                        aria-label="Filter student status"
                        value={statusFilter}
                        onChange={event =>
                            setStatusFilter(
                                event.target.value as typeof statusFilter
                            )
                        }
                        className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm"
                    >

                        <option value="all">All Students</option>
                        <option value="active">Active Students</option>
                        <option value="inactive">Inactive Students</option>

                    </select>

                </div>

                {loading ? (

                    <div className="text-center py-12">

                        <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto" />

                        <p className="text-sm text-gray-500 mt-3">
                            Loading student directory...
                        </p>

                    </div>

                ) : loadError ? (

                    <div className="bg-red-50 rounded-xl p-4 mt-5">

                        <p className="text-sm text-red-600">
                            {loadError}
                        </p>

                        <button
                            onClick={() =>
                                setRefreshKey(previous => previous + 1)
                            }
                            className="font-semibold text-sm text-red-700 mt-3"
                        >
                            Try Again
                        </button>

                    </div>

                ) : filteredStudents.length === 0 ? (

                    <div className="text-center py-12">

                        <Users className="w-12 h-12 text-gray-300 mx-auto" />

                        <p className="font-semibold mt-4">
                            No students found
                        </p>

                        <p className="text-sm text-gray-500 mt-2">
                            Register a student or adjust your filters.
                        </p>

                    </div>

                ) : (

                    <div className="space-y-3 mt-5">

                        {filteredStudents.map(student => {

                            const initials = student.name
                                .split(/\s+/)
                                .filter(Boolean)
                                .slice(0, 2)
                                .map(part => part[0].toUpperCase())
                                .join('')

                            return (

                                <article
                                    key={student.id}
                                    className="border border-gray-200 rounded-2xl p-4"
                                >

                                    <div className="flex flex-wrap items-center justify-between gap-4">

                                        <div className="flex items-center gap-3 min-w-0">

                                            <div className="w-12 h-12 bg-green-50 text-green-700 rounded-xl flex items-center justify-center font-bold shrink-0">

                                                {initials}

                                            </div>

                                            <div className="min-w-0">

                                                <h4 className="font-semibold break-words">

                                                    {student.name}

                                                </h4>

                                                <p className="text-xs text-gray-500 mt-1 break-all">

                                                    {student.student_id ||
                                                        'Registration not assigned'}

                                                </p>

                                            </div>

                                        </div>

                                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                            student.is_active
                                                ? 'bg-green-50 text-green-700'
                                                : 'bg-gray-100 text-gray-600'
                                        }`}>

                                            {student.is_active
                                                ? 'Active'
                                                : 'Inactive'}

                                        </span>

                                    </div>

                                    <div className="grid grid-cols-2 gap-3 bg-gray-50 rounded-xl p-3 mt-4">

                                        <div>

                                            <p className="text-xs text-gray-500">
                                                Block
                                            </p>

                                            <p className="text-sm font-medium mt-1">

                                                {student.block || '—'}

                                            </p>

                                        </div>

                                        <div>

                                            <p className="text-xs text-gray-500">
                                                Room
                                            </p>

                                            <p className="text-sm font-medium mt-1">

                                                {student.room || '—'}

                                            </p>

                                        </div>

                                    </div>

                                    <button
                                        type="button"
                                        disabled={actionInProgress}
                                        onClick={() =>
                                            void changeStudentStatus(student)
                                        }
                                        className={`w-full rounded-xl py-3 text-sm font-semibold mt-4 flex items-center justify-center gap-2 disabled:opacity-50 ${
                                            student.is_active
                                                ? 'bg-red-50 text-red-600'
                                                : 'bg-green-50 text-green-700'
                                        }`}
                                    >

                                        {updatingStudent === student.id && (

                                            <Loader2
                                                size={17}
                                                className="animate-spin"
                                            />

                                        )}

                                        {student.is_active
                                            ? 'Deactivate Account'
                                            : 'Reactivate Account'}

                                    </button>

                                
                                    <StudentAccountActions
                                        student={student}
                                        hostelId={hostelId}
                                        disabled={actionInProgress}
                                        onUpdated={() => {
                                            setRefreshKey(previous => previous + 1)
                                            onUpdated()
                                        }}
                                    />

</article>

                            )
                        })}

                    </div>

                )}

                <p className="text-xs text-gray-400 mt-5 leading-relaxed">

                    Account status controls access to MealCheck.
                    Historical meal records are preserved when
                    a student's account is deactivated.
                    Active status does not indicate password
                    setup completion.

                </p>

            </div>

        </section>

    )
}