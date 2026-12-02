import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import ExcelJS from 'exceljs'

const source = ts.transpileModule(readFileSync(new URL('../src/app/dashboard/helpers/billing-excel.ts', import.meta.url), 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
}).outputText.replace("import { Workbook } from 'exceljs';", `import ExcelJS from '${import.meta.resolve('exceljs')}'; const { Workbook } = ExcelJS;`)
const { buildBillingExcel } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)

test('exports a real XLSX with separate cells, numeric amounts and literal text', async () => {
  const bytes = await buildBillingExcel([{
    id: '001', patientId: '002', occurredAt: '2026-11-28 09:30',
    patientName: '=1+1', station: undefined, category: 'Atención',
    description: 'Consulta, revisión; "niño"\nControl', quantity: 2,
    unitPrice: 1234.5, total: 2469, status: 'Pendiente', source: 'Manual'
  }])
  assert.equal(Buffer.from(bytes).subarray(0, 2).toString(), 'PK')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(bytes)
  const sheet = workbook.getWorksheet('Facturación')
  assert.equal(sheet.columnCount, 10)
  assert.equal(sheet.rowCount, 2)
  assert.equal(sheet.getCell('B2').value, '=1+1')
  assert.equal(sheet.getCell('B2').type, ExcelJS.ValueType.String)
  assert.equal(sheet.getCell('C2').value, '')
  assert.equal(sheet.getCell('E2').value, 'Consulta, revisión; "niño" Control')
  assert.equal(sheet.getCell('G2').value, 1234.5)
  assert.equal(sheet.getCell('H2').value, 2469)
  assert.equal(sheet.getCell('H2').numFmt, '#,##0.00')
  assert.ok(sheet.autoFilter)
  assert.equal(sheet.views[0].ySplit, 1)
})
