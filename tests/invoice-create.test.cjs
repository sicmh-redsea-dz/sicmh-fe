const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve, dirname } = require('node:path')
const Module = require('node:module')
const { test } = require('node:test')
const rx = require('rxjs')
const ts = require('typescript')
const filename = resolve(__dirname, '../src/app/dashboard/components/drawer-body-components/invoice/invoice.component.ts')
const loaded = new Module(filename, module)
loaded.filename = filename
loaded.paths = Module._nodeModulePaths(dirname(filename))
const alerts = []
loaded.require = name => name === '@angular/core' ? { Component: () => x => x } :
  name === 'sweetalert2' ? { fire: (...args) => { alerts.push(args); return new Promise(() => {}) } } :
  name === 'rxjs' ? rx : {}
loaded._compile(ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: {
  esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
} }).outputText, filename)
function fixture() {
  const c = Object.create(loaded.exports.InvoiceComponent.prototype)
  const values = { patient: 'patient', doctor: 'doctor', date: '2026-12-02', pMethod: 'cash',
    elderlyDiscount: false, elderlyDiscountPercent: 25, discount: 0, promCode: '' }
  c.invoiceForm = { get: key => key === 'service' ? { clear() {} } : {
    get value() { return values[key] }, setValue(value) { values[key] = value },
  }, getRawValue: () => ({ ...values, service: [] }), invalid: false }
  Object.assign(c, { isReadOnly: false, invoiceSaving: false, serviceSaving: false, serviceRemoving: new Set(),
    draftServiceIds: new Map(), chargeItems: [], selectedServices: [], selectedServiceId: 'service',
    options: { services: [{ id: 'service', serviceName: 'Consulta', servicePrice: 350 }] },
    isDrawerSetToUpd: () => false, manualPrice: null, manualDescription: '' })
  return { c, values }
}
test('a new invoice accepts catalog and manual charges, discounts, and local removal without API writes', () => {
  const { c, values } = fixture()
  c.onAddService()
  assert.equal(c.totalAmount, 350)
  assert.equal(c.draftServiceIds.get(c.chargeItems[0].id), 'service')
  c.manualDescription = 'Procedimiento'; c.manualPrice = 100; c.onAddManualCharge()
  assert.equal(c.totalAmount, 450)
  values.elderlyDiscount = true; c.loadMutableData()
  assert.equal(c.totalAmount, 337.5)
  c.onRemoveService(c.chargeItems[0].id)
  assert.equal(c.totalAmount, 75)
  assert.equal(c.draftServiceIds.size, 0)
})
test('save includes line items, blocks repeated submits in flight, and retains draft on failure', () => {
  const { c } = fixture()
  c.onAddService()
  const request = new rx.Subject()
  let calls = 0
  c.invoiceService = { createInvoice: payload => {
    calls++
    assert.deepEqual(payload.lineItems, [{ serviceId: 'service', description: 'Consulta', quantity: 1, unitPrice: 350 }])
    return request
  } }
  c.onHandleSubmit(); c.onHandleSubmit()
  assert.equal(calls, 1)
  assert.equal(c.invoiceSaving, true)
  request.error('Failed')
  assert.equal(c.invoiceSaving, false)
  assert.equal(c.chargeItems.length, 1)
})
test('empty invoices, negative manual charges, and read-only additions are rejected', () => {
  const { c } = fixture()
  c.invoiceService = { createInvoice: () => { throw Error('Must not save') } }
  c.onHandleSubmit()
  c.manualDescription = 'Invalid'; c.manualPrice = -1; c.onAddManualCharge()
  assert.equal(c.chargeItems.length, 0)
  c.isReadOnly = true; c.onAddService()
  assert.equal(c.chargeItems.length, 0)
})

test('successful creation refreshes the invoice list and closes the draft immediately', () => {
  const { c } = fixture()
  c.onAddService()
  let refreshes = 0, closed = 0
  c.drawerParams = { triggerInvoiceRefresh: () => { refreshes++ } }
  c.onHandleCancel = () => { closed++ }
  c.invoiceService = { createInvoice: () => rx.of(true) }
  c.onHandleSubmit()
  assert.equal(refreshes, 1)
  assert.equal(closed, 1)
  assert.equal(c.invoiceSaving, false)
})

test('manual charges on existing pending invoices persist and update totals', () => {
  const { c } = fixture()
  c.isDrawerSetToUpd = () => true
  c.invoiceIdToUpd = () => 'invoice-number'
  c.manualDescription = 'Procedimiento'; c.manualPrice = 125
  let updated
  c.drawerParams = { updateInvoiceMonto: (id, total) => { updated = { id, total } } }
  c.billingService = { createManualCharge: payload => {
    assert.equal(payload.invoiceNumber, 'invoice-number')
    return rx.of({ ...payload, id: 'charge', total: 125, source: 'manual' })
  } }
  c.onAddManualCharge()
  assert.deepEqual(updated, { id: 'invoice-number', total: 125 })
  assert.equal(c.manualPrice, null)
  assert.equal(c.serviceSaving, false)
})


test('manual charge button enables only with a valid description and amount', () => {
  const { c } = fixture()
  assert.equal(c.canAddManualCharge, false)
  c.manualDescription = 'Cargo adicional'
  assert.equal(c.canAddManualCharge, false)
  for (const invalid of [-1, NaN, Infinity]) {
    c.manualPrice = invalid
    assert.equal(c.canAddManualCharge, false)
    c.onAddManualCharge()
  }
  assert.equal(c.chargeItems.length, 0)
  c.manualPrice = 125
  assert.equal(c.canAddManualCharge, true)
  c.serviceSaving = true
  assert.equal(c.canAddManualCharge, false)
  c.serviceSaving = false
  c.onAddManualCharge()
  assert.equal(c.totalAmount, 125)
  assert.equal(c.canAddManualCharge, false)
})

test('adding a manual charge to an existing invoice retains prior charges and applies discounts', () => {
  const { c, values } = fixture()
  c.onAddService()
  c.isDrawerSetToUpd = () => true
  c.invoiceIdToUpd = () => 'invoice-number'
  c.manualDescription = 'Procedimiento'; c.manualPrice = 100
  values.elderlyDiscount = true
  values.elderlyDiscountPercent = 25
  let updated
  c.drawerParams = { updateInvoiceMonto: (id, total) => { updated = { id, total } } }
  c.billingService = { createManualCharge: payload => {
    assert.equal(payload.description, 'Procedimiento')
    assert.equal(payload.unitPrice, 100)
    return rx.of({ ...payload, id: 'manual-charge', total: 100, source: 'manual' })
  } }
  c.onAddManualCharge()
  assert.equal(c.chargeItems.length, 2)
  assert.equal(c.subtotalAmount, 450)
  assert.equal(c.discountAmount, 112.5)
  assert.deepEqual(updated, { id: 'invoice-number', total: 337.5 })
  assert.equal(values.amount, '337.50')
})
