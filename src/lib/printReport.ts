type ReportValue = string | number | boolean | null

interface PrintReportOptions {
    title: string
    subtitle: string
    rows: ReportValue[][]
    notes?: string[]
}

export function printReport({
                                title,
                                subtitle,
                                rows,
                                notes = [],
                            }: PrintReportOptions) {

    const popup = window.open(
        '',
        '_blank',
        'width=1100,height=800'
    )

    if (!popup) {
        alert('Please allow pop-ups to open the printable report.')
        return
    }

    popup.opener = null

    const doc = popup.document

    doc.title = `MealCheck - ${title}`

    const style = doc.createElement('style')

    style.textContent = `
        * {
            box-sizing: border-box;
        }

        body {
            font-family: Arial, sans-serif;
            background: white;
            color: #17251e;
            padding: 32px;
            margin: 0;
            color-scheme: light;
        }

        header {
            border-bottom: 3px solid #059669;
            padding-bottom: 20px;
            margin-bottom: 24px;
        }

        h1 {
            color: #059669;
            font-size: 28px;
            margin: 0 0 8px;
        }

        h2 {
            font-size: 22px;
            margin-bottom: 8px;
        }

        p {
            font-size: 13px;
            line-height: 1.6;
            color: #475569;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 24px;
            font-size: 11px;
        }

        th {
            background: #e8f5ee;
            font-weight: bold;
        }

        th, td {
            border: 1px solid #d1d5db;
            padding: 8px;
            text-align: left;
            overflow-wrap: anywhere;
        }

        tr {
            break-inside: avoid;
        }

        thead {
            display: table-header-group;
        }

        footer {
            border-top: 1px solid #d1d5db;
            padding-top: 16px;
            margin-top: 30px;
            font-size: 11px;
            color: #64748b;
        }

        button {
            background: #047857;
            color: white;
            padding: 12px 20px;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
        }

        @page {
            size: A4 landscape;
            margin: 12mm;
        }

        @media print {
            body {
                padding: 0;
            }

            button {
                display: none;
            }

            table {
                font-size: 9px;
            }

            th, td {
                padding: 5px;
            }

            * {
                print-color-adjust: exact;
                -webkit-print-color-adjust: exact;
            }
        }
    `

    doc.head.appendChild(style)

    function appendText(
        parent: HTMLElement,
        tag: string,
        value: string
    ) {
        const element = doc.createElement(tag)
        element.textContent = value
        parent.appendChild(element)
        return element
    }

    const header = doc.createElement('header')

    appendText(header, 'h1', 'MealCheck')
    appendText(
        header,
        'p',
        'Institution Meal & Food Waste Management'
    )

    doc.body.appendChild(header)

    appendText(doc.body, 'h2', title)
    appendText(doc.body, 'p', subtitle)

    appendText(
        doc.body,
        'p',
        `Report generated: ${new Date().toLocaleString('en-IN')}`
    )

    const button = doc.createElement('button')

    button.textContent = 'Print / Save as PDF'

    button.onclick = () => popup.print()

    doc.body.appendChild(button)

    const table = doc.createElement('table')
    const thead = doc.createElement('thead')
    const tbody = doc.createElement('tbody')

    rows.forEach((row, index) => {

        const tr = doc.createElement('tr')

        row.forEach(value => {

            const cell = doc.createElement(
                index === 0 ? 'th' : 'td'
            )

            cell.textContent =
                value === null
                    ? '—'
                    : String(value)

            tr.appendChild(cell)

        })

        if (index === 0) {
            thead.appendChild(tr)
        } else {
            tbody.appendChild(tr)
        }

    })

    table.appendChild(thead)
    table.appendChild(tbody)

    doc.body.appendChild(table)

    for (const note of notes) {
        appendText(doc.body, 'p', note)
    }

    const footer = doc.createElement('footer')

    footer.textContent =
        'MealCheck · Management Report · Generated from recorded operational data'

    doc.body.appendChild(footer)

    popup.focus()

}