import { fmtDMY } from '@/lib/format'

export interface MatrixCell {
  text: string
  kind: 'ok' | 'redo' | 'none' | 'na'
}
export interface MatrixRow {
  name: string
  position: string
  department: string
  start: string
  due: string
  overdue: boolean
  cells: MatrixCell[]
  passed: number
  total: number
}
export interface DeptSummary {
  dept: string
  pct: number
  passedPeople: number
  people: number
}

/** Executive Excel report: summary sheet + compliance matrix sheet. */
export async function exportComplianceXlsx(opts: { courses: string[]; rows: MatrixRow[]; summary: DeptSummary[]; scopeLabel: string }) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  const head = (ws: import('exceljs').Worksheet) => {
    const r = ws.getRow(ws.rowCount)
    r.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF253668' } }
  }
  const s = wb.addWorksheet('Summary')
  s.addRow([`SOP Compliance Report — ${opts.scopeLabel}`]).font = { bold: true, size: 14 }
  s.addRow([`วันที่ออกรายงาน ${fmtDMY(new Date())}`])
  s.addRow([])
  s.addRow(['แผนก', 'ผ่านครบ (คน)', 'ทั้งหมด (คน)', '% ผ่าน'])
  head(s)
  for (const d of opts.summary) s.addRow([d.dept, d.passedPeople, d.people, d.pct / 100]).getCell(4).numFmt = '0%'
  s.columns = [{ width: 26 }, { width: 16 }, { width: 16 }, { width: 10 }]

  const m = wb.addWorksheet('Matrix')
  m.addRow(['พนักงาน', 'ตำแหน่ง', 'แผนก', 'วันเริ่มงาน', 'กำหนด Onboarding (90 วัน)', ...opts.courses, 'ผ่านรวม'])
  head(m)
  for (const r of opts.rows) {
    const row = m.addRow([r.name, r.position, r.department, r.start, r.overdue ? `${r.due} (เกินกำหนด)` : r.due, ...r.cells.map((c) => c.text), `${r.passed}/${r.total}`])
    r.cells.forEach((c, i) => {
      const color = c.kind === 'ok' ? 'FFDCFCE7' : c.kind === 'redo' ? 'FFFEF3C7' : c.kind === 'none' ? 'FFEEF0F3' : null
      if (color) row.getCell(6 + i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } }
    })
  }
  m.columns = [{ width: 24 }, { width: 22 }, { width: 18 }, { width: 13 }, { width: 24 }, ...opts.courses.map(() => ({ width: 18 })), { width: 10 }]
  m.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }]

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `sop-compliance_${new Date().toISOString().slice(0, 10)}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
