import { Workbook } from 'exceljs'
import type { BillingLedgerItem } from '../interface/billing.interface'

export async function buildBillingExcel(items: BillingLedgerItem[]) {
  const workbook = new Workbook()
  workbook.creator = 'MedIT'
  const sheet = workbook.addWorksheet('Facturación', {
    views: [{ state: 'frozen', ySplit: 1 }]
  })
  sheet.columns = [
    { header: 'Fecha', width: 25 },
    { header: 'Paciente', width: 35 },
    { header: 'Estación', width: 20 },
    { header: 'Categoría', width: 22 },
    { header: 'Descripción', width: 55 },
    { header: 'Cantidad', width: 14 },
    { header: 'Precio', width: 18 },
    { header: 'Total', width: 18 },
    { header: 'Estado', width: 18 },
    { header: 'Origen', width: 20 }
  ]
  for (const item of items) {
    sheet.addRow([
      item.occurredAt, item.patientName, item.station ?? '', item.category,
      item.description.replace(/\r?\n/g, ' '), Number(item.quantity),
      Number(item.unitPrice), Number(item.total), item.status, item.source
    ])
  }
  sheet.autoFilter = { from: 'A1', to: 'J1' }
  sheet.getColumn(6).numFmt = '#,##0.########'
  sheet.getColumn(7).numFmt = '#,##0.00'
  sheet.getColumn(8).numFmt = '#,##0.00'
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF164E63' } }
  sheet.getRow(1).height = 24
  return workbook.xlsx.writeBuffer()
}
