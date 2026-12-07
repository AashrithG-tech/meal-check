import Papa from 'papaparse'

export const MAX_IMPORT_ROWS = 100
export const MAX_FILE_SIZE = 1024 * 1024

export interface StudentImportPayload {
    name: string
    registration_number: string
    email: string
    room: string | null
    block: string | null
}

export type ImportStatus =
    | 'ready'
    | 'invalid'
    | 'processing'
    | 'success'
    | 'failed'
    | 'unconfirmed'

export interface StudentImportRow
    extends StudentImportPayload {

    rowNumber: number
    status: ImportStatus
    errors: string[]
    message: string
    studentId?: string
}

const requiredHeaders = [
    'name',
    'registration_number',
    'email',
]

const allowedHeaders = [
    ...requiredHeaders,
    'room',
    'block',
]

function normalizeHeader(value: string): string {

    return value
        .replace(/^\uFEFF/, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
}

export async function parseStudentCSV(
    file: File,
    existingRegistrations: string[] = []
): Promise<StudentImportRow[]> {

    if (!file.name.toLowerCase().endsWith('.csv')) {

        throw new Error(
            'Please select a valid CSV file.'
        )
    }

    if (file.size > MAX_FILE_SIZE) {

        throw new Error(
            'CSV file must be smaller than 1 MB.'
        )
    }

    const content = await file.text()

    const result = Papa.parse<Record<string, string>>(
        content,
        {
            header: true,
            skipEmptyLines: 'greedy',
            transformHeader: normalizeHeader,
        }
    )

    if (result.errors.length > 0) {

        throw new Error(
            'Invalid CSV structure. Check the columns and formatting.'
        )
    }

    const headers = result.meta.fields ?? []

    if (
        Object.keys(
            result.meta.renamedHeaders ?? {}
        ).length > 0 ||
        new Set(headers).size !== headers.length
    ) {

        throw new Error(
            'Duplicate column headers detected.'
        )
    }

    const missingHeaders = requiredHeaders.filter(
        header => !headers.includes(header)
    )

    if (missingHeaders.length > 0) {

        throw new Error(
            `Missing required columns: ${missingHeaders.join(', ')}`
        )
    }

    const unknownHeaders = headers.filter(
        header => !allowedHeaders.includes(header)
    )

    if (unknownHeaders.length > 0) {

        throw new Error(
            `Unsupported columns: ${unknownHeaders.join(', ')}`
        )
    }

    if (result.data.length === 0) {

        throw new Error(
            'The CSV file does not contain any students.'
        )
    }

    if (result.data.length > MAX_IMPORT_ROWS) {

        throw new Error(
            `A maximum of ${MAX_IMPORT_ROWS} students can be imported per batch.`
        )
    }

    const registrationCounts = new Map<string, number>()

    const emailCounts = new Map<string, number>()

    const existing = new Set(
        existingRegistrations.map(
            value => value.trim().toUpperCase()
        )
    )

    const normalizedRows = result.data.map(row => ({

        name: (row.name ?? '').trim(),

        registration_number:
            (row.registration_number ?? '')
                .trim()
                .toUpperCase(),

        email:
            (row.email ?? '')
                .trim()
                .toLowerCase(),

        room: (row.room ?? '').trim() || null,

        block: (row.block ?? '').trim() || null,

    }))

    for (const row of normalizedRows) {

        if (row.registration_number) {

            registrationCounts.set(
                row.registration_number,
                (registrationCounts.get(
                    row.registration_number
                ) ?? 0) + 1
            )
        }

        if (row.email) {

            emailCounts.set(
                row.email,
                (emailCounts.get(row.email) ?? 0) + 1
            )
        }
    }

    return normalizedRows.map((row, index) => {

        const errors: string[] = []

        if (
            !row.name ||
            row.name.length > 150
        ) {

            errors.push(
                'Name is required and must not exceed 150 characters.'
            )
        }

        if (
            !row.registration_number ||
            row.registration_number.length > 50
        ) {

            errors.push(
                'Registration number is required and must not exceed 50 characters.'
            )
        }

        if (
            row.email.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
                row.email
            )
        ) {

            errors.push(
                'Invalid email address.'
            )
        }

        if ((row.room?.length ?? 0) > 50) {

            errors.push(
                'Room number exceeds 50 characters.'
            )
        }

        if ((row.block?.length ?? 0) > 100) {

            errors.push(
                'Block exceeds 100 characters.'
            )
        }

        if (
            row.registration_number &&
            (registrationCounts.get(
                row.registration_number
            ) ?? 0) > 1
        ) {

            errors.push(
                'Duplicate registration number in CSV.'
            )
        }

        if (
            row.email &&
            (emailCounts.get(row.email) ?? 0) > 1
        ) {

            errors.push(
                'Duplicate email address in CSV.'
            )
        }

        if (
            existing.has(row.registration_number)
        ) {

            errors.push(
                'Registration number already exists in the loaded student directory.'
            )
        }

        return {

            ...row,

            rowNumber: index + 1,

            status: errors.length > 0
                ? 'invalid'
                : 'ready',

            errors,

            message: '',

        }
    })
}

function downloadCSV(
    content: string,
    filename: string
) {

    const blob = new Blob(
        ['\uFEFF', content],
        {
            type: 'text/csv;charset=utf-8;',
        }
    )

    const url = URL.createObjectURL(blob)

    const link = document.createElement('a')

    link.href = url
    link.download = filename

    document.body.appendChild(link)

    link.click()

    link.remove()

    window.setTimeout(
        () => URL.revokeObjectURL(url),
        1000
    )
}

export function downloadStudentTemplate() {

    const csv = Papa.unparse(
        [
            {
                name: 'Example Student',
                registration_number: 'MC-TEST-003',
                email: 'test03@mealcheck.example',
                room: '303',
                block: 'B',
            },
        ],
        {
            columns: allowedHeaders,
            escapeFormulae: true,
        }
    )

    downloadCSV(
        csv,
        'mealcheck-student-template.csv'
    )
}

export function downloadImportResults(
    rows: StudentImportRow[]
) {

    const csv = Papa.unparse(
        rows.map(row => ({

            record_number: row.rowNumber,

            name: row.name,

            registration_number:
            row.registration_number,

            email: row.email,

            room: row.room ?? '',

            block: row.block ?? '',

            status: row.status,

            student_id: row.studentId ?? '',

            result:
                row.errors.join('; ') ||
                row.message,

        })),
        {
            escapeFormulae: true,
        }
    )

    downloadCSV(
        csv,
        'mealcheck-import-results.csv'
    )
}