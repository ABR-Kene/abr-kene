import { MONTHS_TH, WEEKDAYS_TH, defaultCodeFor, parseISO, toISO, weekdayOf } from './shifts.ts'
import type { Period } from './shifts.ts'

export interface TemplateEmployee {
  employee_code: string
  full_name: string
}

export interface TemplateShiftType {
  code: string
  name: string
  start_time: string | null
  end_time: string | null
  is_off: boolean
}

export interface ParsedAssignment {
  employee_code: string
  work_date: string
  shift_code: string
}

const HEADER_CODE = 'รหัสพนักงาน'
const HEADER_NAME = 'ชื่อ-สกุล'
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '-')

/**
 * Builds an .xlsx template: one row per employee, one column per day of the period.
 * Cells come pre-filled (existing assignments, otherwise Office Mon-Fri / OFF Sat-Sun)
 * with a dropdown of valid shift codes.
 */
export async function buildTemplate(opts: {
  period: Period
  department: string
  employees: TemplateEmployee[]
  shiftTypes: TemplateShiftType[]
  /** existing[employee_code][date] = code */
  existing?: Record<string, Record<string, string>>
}): Promise<ArrayBuffer> {
  const { period, department, employees, shiftTypes, existing = {} } = opts
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('ตารางกะ', { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] })

  const lastCol = 2 + period.days.length
  ws.mergeCells(1, 1, 1, Math.min(lastCol, 10))
  ws.getCell(1, 1).value = `ตารางกะ แผนก ${department} รอบ ${period.label}`
  ws.getCell(1, 1).font = { bold: true, size: 14 }
  ws.mergeCells(2, 1, 2, Math.min(lastCol, 10))
  ws.getCell(2, 1).value =
    'กรอกรหัสกะในแต่ละวัน (ดูรหัสในชีต "รหัสกะ") อย่าแก้แถวหัวตาราง รหัสพนักงาน และรูปแบบวันที่ แล้วนำเข้าไฟล์นี้ในระบบ'

  ws.getCell(4, 1).value = HEADER_CODE
  ws.getCell(4, 2).value = HEADER_NAME
  ws.getColumn(1).width = 18
  ws.getColumn(2).width = 24

  period.days.forEach((day, i) => {
    const col = 3 + i
    const wd = weekdayOf(day)
    ws.getCell(3, col).value = WEEKDAYS_TH[wd]
    ws.getCell(4, col).value = day // text YYYY-MM-DD, parsed back on import
    ws.getColumn(col).width = 11
    for (const row of [3, 4]) {
      const c = ws.getCell(row, col)
      c.alignment = { horizontal: 'center' }
      if (wd === 0 || wd === 6) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE7B0' } }
    }
  })
  for (const c of [1, 2]) ws.getCell(4, c).font = { bold: true }
  for (let c = 3; c <= lastCol; c++) ws.getCell(4, c).font = { bold: true }

  const codes = shiftTypes.map((s) => s.code)
  const listFormula = `"${codes.join(',')}"`
  employees.forEach((emp, r) => {
    const row = 5 + r
    ws.getCell(row, 1).value = emp.employee_code
    ws.getCell(row, 2).value = emp.full_name
    period.days.forEach((day, i) => {
      const cell = ws.getCell(row, 3 + i)
      cell.value = existing[emp.employee_code]?.[day] ?? defaultCodeFor(day)
      cell.alignment = { horizontal: 'center' }
      cell.dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [listFormula],
        showErrorMessage: true,
        errorTitle: 'รหัสกะไม่ถูกต้อง',
        error: `เลือกจาก: ${codes.join(', ')}`,
      }
    })
  })

  const legend = wb.addWorksheet('รหัสกะ')
  legend.columns = [
    { header: 'รหัส', key: 'code', width: 12 },
    { header: 'ชื่อกะ', key: 'name', width: 16 },
    { header: 'เวลาเข้า', key: 'start', width: 12 },
    { header: 'เวลาออก', key: 'end', width: 12 },
  ]
  for (const s of shiftTypes) {
    legend.addRow({ code: s.code, name: s.name, start: s.is_off ? '-' : hhmm(s.start_time), end: s.is_off ? '-' : hhmm(s.end_time) })
  }
  legend.getRow(1).font = { bold: true }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

function cellDateISO(value: unknown, text: string): string | null {
  if (value instanceof Date) return toISO(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate())
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  return null
}

/** Reads a filled template back. Unknown codes are reported, blank cells are skipped. */
export async function parseTemplate(
  buf: ArrayBuffer,
  validCodes: Set<string>,
): Promise<{ assignments: ParsedAssignment[]; errors: string[] }> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const ws = wb.worksheets[0]
  const errors: string[] = []
  const assignments: ParsedAssignment[] = []
  if (!ws) return { assignments, errors: ['ไม่พบชีตข้อมูลในไฟล์'] }

  let headerRow = 0
  for (let r = 1; r <= 10; r++) {
    if (ws.getCell(r, 1).text.trim() === HEADER_CODE) {
      headerRow = r
      break
    }
  }
  if (!headerRow) return { assignments, errors: [`ไม่พบแถวหัวตาราง "${HEADER_CODE}" กรุณาใช้ไฟล์ Template จากระบบ`] }

  const dateCols: { col: number; date: string }[] = []
  for (let c = 3; c <= ws.columnCount; c++) {
    const cell = ws.getCell(headerRow, c)
    const date = cellDateISO(cell.value, cell.text.trim())
    if (date) dateCols.push({ col: c, date })
  }
  if (dateCols.length === 0) return { assignments, errors: ['ไม่พบคอลัมน์วันที่ในแถวหัวตาราง'] }

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const code = ws.getCell(r, 1).text.trim()
    if (!code) continue
    for (const { col, date } of dateCols) {
      const shift = ws.getCell(r, col).text.trim().toUpperCase()
      if (!shift) continue
      if (!validCodes.has(shift)) {
        const { d, m } = parseISO(date)
        errors.push(`แถว ${r} (${code}) วันที่ ${d} ${MONTHS_TH[m - 1]}: รหัสกะ "${shift}" ไม่ถูกต้อง`)
        continue
      }
      assignments.push({ employee_code: code, work_date: date, shift_code: shift })
    }
  }
  return { assignments, errors }
}
