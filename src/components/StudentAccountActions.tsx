import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import {
    Pencil,
    Mail,
    Save,
    X,
    Loader2,
    CheckCircle2,
    AlertCircle,
} from 'lucide-react'

import { supabase } from '../lib/supabase'

interface Student {
    id: string
    name: string
    student_id: string | null
    hostel_id: string
    room: string | null
    block: string | null
    is_active: boolean
}

interface Props {
    student: Student
    hostelId: string
    disabled?: boolean
    onUpdated: () => void
}

export default function StudentAccountActions({
                                                  student,
                                                  hostelId,
                                                  disabled = false,
                                                  onUpdated,
                                              }: Props) {

    const [editing, setEditing] = useState(false)

    const [name, setName] = useState('')
    const [registration, setRegistration] = useState('')
    const [room, setRoom] = useState('')
    const [block, setBlock] = useState('')

    const [saving, setSaving] = useState(false)
    const [sending, setSending] = useState(false)

    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const busy = useRef(false)

    const unavailable =
        disabled ||
        saving ||
        sending ||
        student.hostel_id !== hostelId

    function openEditor() {

        if (unavailable || busy.current) return

        setName(student.name)
        setRegistration(student.student_id ?? '')
        setRoom(student.room ?? '')
        setBlock(student.block ?? '')

        setError('')
        setSuccess('')
        setEditing(true)
    }

    function closeEditor() {

        if (busy.current) return

        setEditing(false)
        setError('')
    }

    async function saveStudent(
        event: FormEvent<HTMLFormElement>
    ) {

        event.preventDefault()

        if (busy.current || unavailable) return

        const normalizedName = name.trim()

        const normalizedRegistration =
            registration.trim().toUpperCase()

        if (!normalizedName || !normalizedRegistration) {

            setError(
                'Name and registration number are required.'
            )

            return
        }

        busy.current = true

        setSaving(true)
        setError('')
        setSuccess('')

        try {

            const { error: updateError } =
                await supabase.rpc(
                    'update_managed_student',
                    {
                        p_student_id: student.id,
                        p_name: normalizedName,
                        p_registration_number:
                        normalizedRegistration,
                        p_room: room.trim() || null,
                        p_block: block.trim() || null,
                    }
                )

            if (updateError) {

                if (updateError.code === '23505') {

                    throw new Error(
                        'This registration number is already assigned to another student.'
                    )
                }

                if (updateError.code === '42501') {

                    throw new Error(
                        'You are not authorized to update this student.'
                    )
                }

                throw new Error(
                    'Unable to update student details.'
                )
            }

            setEditing(false)

            setSuccess(
                'Student details updated successfully.'
            )

            onUpdated()

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : 'Unable to save student details.'
            )

        } finally {

            busy.current = false
            setSaving(false)

        }
    }

    async function sendInvitation() {

        if (
            busy.current ||
            unavailable ||
            !student.is_active
        ) return

        const confirmed = window.confirm(
            `Request a password setup email for ${student.name}? This will use the email address registered to their account.`
        )

        if (!confirmed) return

        busy.current = true

        setSending(true)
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
                    'invite-student',
                    {
                        body: {
                            student_id: student.id,
                        },
                        headers: {
                            Authorization:
                                `Bearer ${session.access_token}`,
                        },
                    }
                )

            if (functionError) {

                const response = (
                    functionError as {
                        context?: Response
                    }
                ).context

                if (response instanceof Response) {

                    const body = await response
                        .clone()
                        .json()
                        .catch(() => null)

                    if (typeof body?.message === 'string') {
                        throw new Error(body.message)
                    }
                }

                throw new Error(
                    'Unable to confirm the invitation request. Check email delivery before retrying.'
                )
            }

            if (!data?.success) {

                throw new Error(
                    data?.message ||
                    'Invitation request could not be confirmed.'
                )
            }

            setSuccess(
                'Password setup email requested successfully.'
            )

        } catch (error) {

            setError(
                error instanceof Error
                    ? error.message
                    : 'Unable to request invitation.'
            )

        } finally {

            busy.current = false
            setSending(false)

        }
    }

    const fields = [
        {
            label: 'Full Name',
            value: name,
            setter: setName,
            maxLength: 150,
            required: true,
        },
        {
            label: 'Registration Number',
            value: registration,
            setter: setRegistration,
            maxLength: 50,
            required: true,
        },
        {
            label: 'Room Number',
            value: room,
            setter: setRoom,
            maxLength: 50,
            required: false,
        },
        {
            label: 'Hostel Block',
            value: block,
            setter: setBlock,
            maxLength: 100,
            required: false,
        },
    ]

    return (

        <div className="mt-4 space-y-3">

            {error && (

                <div
                    role="alert"
                    className="bg-red-50 text-red-700 rounded-xl p-3 flex gap-2 text-sm"
                >

                    <AlertCircle
                        size={18}
                        className="shrink-0"
                    />

                    <p>{error}</p>

                </div>

            )}

            {success && (

                <div
                    role="status"
                    className="bg-green-50 text-green-700 rounded-xl p-3 flex gap-2 text-sm"
                >

                    <CheckCircle2
                        size={18}
                        className="shrink-0"
                    />

                    <p>{success}</p>

                </div>

            )}

            {!editing ? (

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                    <button
                        type="button"
                        disabled={unavailable}
                        onClick={openEditor}
                        className="border border-gray-200 rounded-xl py-3 px-4 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
                    >

                        <Pencil size={17} />

                        Edit Details

                    </button>

                    <button
                        type="button"
                        disabled={
                            unavailable ||
                            !student.is_active
                        }
                        onClick={() => void sendInvitation()}
                        className="bg-blue-50 text-blue-700 rounded-xl py-3 px-4 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
                    >

                        {sending ? (

                            <Loader2
                                size={17}
                                className="animate-spin"
                            />

                        ) : (

                            <Mail size={17} />

                        )}

                        {sending
                            ? 'Requesting...'
                            : 'Send Setup Email'}

                    </button>

                </div>

            ) : (

                <form
                    onSubmit={saveStudent}
                    className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-4"
                >

                    <div className="flex items-center justify-between">

                        <h4 className="font-semibold">

                            Edit Student Details

                        </h4>

                        <button
                            type="button"
                            disabled={saving}
                            onClick={closeEditor}
                            aria-label="Cancel editing"
                            className="text-gray-500"
                        >

                            <X size={20} />

                        </button>

                    </div>

                    <div className="grid md:grid-cols-2 gap-4">

                        {fields.map(field => (

                            <label
                                key={field.label}
                                className="block"
                            >

                                <span className="text-xs font-medium text-gray-600">

                                    {field.label}

                                </span>

                                <input
                                    type="text"
                                    value={field.value}
                                    maxLength={field.maxLength}
                                    required={field.required}
                                    disabled={unavailable}
                                    onChange={event =>
                                        field.setter(
                                            event.target.value
                                        )
                                    }
                                    className="w-full border border-gray-200 bg-white rounded-xl px-3 py-3 mt-2 text-sm outline-none focus:border-primary"
                                />

                            </label>

                        ))}

                    </div>

                    <p className="text-xs text-gray-500 leading-relaxed">

                        Email address, institution and hostel
                        assignment cannot be changed through
                        this form.

                    </p>

                    <div className="flex flex-wrap gap-3">

                        <button
                            type="submit"
                            disabled={unavailable}
                            className="bg-primary text-white rounded-xl px-4 py-3 text-sm font-semibold flex items-center gap-2 disabled:opacity-40"
                        >

                            {saving ? (

                                <Loader2
                                    size={17}
                                    className="animate-spin"
                                />

                            ) : (

                                <Save size={17} />

                            )}

                            {saving
                                ? 'Saving...'
                                : 'Save Changes'}

                        </button>

                        <button
                            type="button"
                            disabled={saving}
                            onClick={closeEditor}
                            className="border border-gray-200 bg-white rounded-xl px-4 py-3 text-sm"
                        >

                            Cancel

                        </button>

                    </div>

                </form>

            )}

        </div>
    )
}