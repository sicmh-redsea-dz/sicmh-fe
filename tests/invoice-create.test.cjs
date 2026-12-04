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
const totalsExports = {}
new Function('exports', ts.transpileModule(readFileSync(resolve(__dirname, '../src/app/shared/utils/invoice-totals.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText)(totalsExports)
const draftExports = {}
new Function('exports', ts.transpileModule(readFileSync(resolve(__dirname, '../src/app/shared/utils/invoice-discount-draft.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
}).outputText)(draftExports)
loaded.require = name => name === '@angular/core' ? { Component: () => x => x } :
  name === 'sweetalert2' ? { fire: (...args) => { alerts.push(args); return new Promise(() => {}) } } :
  name.includes('invoice-discount-draft') ? draftExports : name.includes('invoice-totals') ? totalsExports : name === 'rxjs' ? rx : {}
loaded._compile(ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: {
  esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true,
} }).outputText, filename)
function fixture() {
  const c = Object.create(loaded.exports.InvoiceComponent.prototype)
  const values = { patient: 'patient', doctor: 'doctor', date: '2026-12-02', pMethod: 'cash',
    elderlyDiscount: false, elderlyDiscountPercent: 25, discount: 0, discountType: 'percentage', discountAmount: 0, promCode: '' }
  c.invoiceForm = { get: key => key === 'service' ? { clear() {} } : {
    get value() { return values[key] }, setValue(value) { values[key] = value },
  }, getRawValue: () => ({ ...values, service: [] }), patchValue: value => Object.assign(values, value), invalid: false }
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


test('fixed L.500 discount on L.3000 is exact and is included in the save payload', () => {
  const { c, values } = fixture()
  c.manualDescription = 'Procedimiento'; c.manualPrice = 3000; c.onAddManualCharge()
  values.discountType = 'amount'; values.discountAmount = 500
  values.discount = 16.667 // Inactive percentage must not affect fixed mode.
  c.loadMutableData()
  assert.equal(c.subtotalAmount, 3000)
  assert.equal(c.discountAmount, 500)
  assert.equal(c.totalAmount, 2500)
  assert.equal(values.amount, '2500.00')
  c.invoiceService = { createInvoice: payload => {
    assert.equal(payload.discountType, 'amount')
    assert.equal(payload.discountAmount, 500)
    return rx.throwError(() => 'Keep draft for assertion')
  } }
  c.onHandleSubmit()
})

test('fixed discounts combine with elderly percentages and never produce a negative total', () => {
  const { c, values } = fixture()
  c.manualDescription = 'Procedimiento'; c.manualPrice = 3000; c.onAddManualCharge()
  Object.assign(values, { discountType: 'amount', discountAmount: 500, elderlyDiscount: true })
  c.loadMutableData()
  assert.equal(c.discountAmount, 1250)
  assert.equal(c.totalAmount, 1750)
  values.discountAmount = 4000; c.loadMutableData()
  assert.equal(c.totalAmount, 0)
  assert.equal(c.discountAmount, 3000)
})


test('closing and reopening a pending invoice restores its discount without payment API calls', () => {
  const storage = new Map()
  global.localStorage = { getItem: () => 'TENANT' }
  global.sessionStorage = { getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) }
  const existing = () => {
    const state = fixture()
    state.c.isDrawerSetToUpd = () => true
    state.c.invoiceIdToUpd = () => 'invoice-1'
    state.c.authService = { currentUser: () => ({ _id: 'user-1' }) }
    return state
  }
  try {
    const first = existing()
    first.c.openDiscountDraft()
    first.values.discountType = 'amount'; first.values.discountAmount = 500
    first.c.loadMutableData()
    first.c.ngOnDestroy()
    const reopened = existing()
    reopened.c.openDiscountDraft()
    assert.equal(reopened.values.discountType, 'amount')
    assert.equal(reopened.values.discountAmount, 500)
    reopened.c.chargeItems = [{ id: 'charge', total: 3000, description: 'Procedure' }]
    reopened.c.loadMutableData()
    assert.equal(reopened.c.totalAmount, 2500)
    reopened.c.clearDiscountDraft()
    assert.equal(storage.size, 0)
    const paid = existing(); paid.c.isReadOnly = true
    paid.c.openDiscountDraft()
    assert.equal(paid.values.discountAmount, 0)
  } finally { delete global.localStorage; delete global.sessionStorage }
})


test('discount recovery is isolated by tenant, user and invoice and does not replace newer saved discounts', () => {
  const map = new Map()
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }
  const { InvoiceDiscountDraft, discountDraftValues, invoiceDiscountDraftKey: key } = draftExports
  const baseline = discountDraftValues({})
  const changed = { ...baseline, discountType: 'amount', discountAmount: 500 }
  const first = new InvoiceDiscountDraft(storage, key('tenant', 'user', 'invoice'), baseline, () => 1000)
  first.remember(changed)
  for (const [tenant, user, invoice] of [['other', 'user', 'invoice'], ['tenant', 'other', 'invoice'], ['tenant', 'user', 'other']]) {
    assert.deepEqual(new InvoiceDiscountDraft(storage, key(tenant, user, invoice), baseline, () => 1000).restore(), {})
  }
  const currentServer = { ...baseline, discountType: 'amount', discountAmount: 750 }
  assert.deepEqual(new InvoiceDiscountDraft(storage, key('tenant', 'user', 'invoice'), currentServer, () => 1000).restore(), { conflict: true })
  assert.equal(map.size, 0)
  first.remember(changed)
  assert.deepEqual(new InvoiceDiscountDraft(storage, key('tenant', 'user', 'invoice'), baseline, () => 1000 + 24 * 60 * 60_000).restore(), {})
})


test('discount saves survive drawer destruction, serialize edits and update the main grid after acknowledgment', () => {
  const { c, values } = fixture()
  c.isDrawerSetToUpd = () => true
  c.invoiceIdToUpd = () => 'invoice-number'
  c.discountPersistenceReady = true
  c.chargeItems = [{ id: 'charge', total: 3000, description: 'Procedure' }]
  const requests = [], grid = []
  c.drawerParams = { updateInvoiceMonto: (id, amount) => grid.push({ id, amount }) }
  c.invoiceService = { savePendingDiscounts: (id, payload) => {
    const response = new rx.Subject(); requests.push({ id, payload, response }); return response
  } }
  values.discountType = 'amount'; values.discountAmount = 500
  c.loadMutableData()
  c.flushPendingDiscountSave()
  assert.equal(requests.length, 1)
  assert.equal(grid.length, 0, 'do not display an unconfirmed database amount')
  values.discountAmount = 750; c.loadMutableData()
  c.afterDiscountSave = () => { throw new Error('Closing the drawer must cancel payment') }
  c.ngOnDestroy()
  c.invoiceIdToUpd = () => '' // Drawer reset must not change the captured target.
  requests[0].response.next({ amount: 2500 }); requests[0].response.complete()
  assert.equal(requests.length, 2)
  assert.equal(requests[1].id, 'invoice-number')
  assert.equal(requests[1].payload.discountAmount, 750)
  requests[1].response.next({ amount: 2250 }); requests[1].response.complete()
  assert.deepEqual(grid, [{ id: 'invoice-number', amount: 2500 }, { id: 'invoice-number', amount: 2250 }])
})

test('failed discount saves retain the pending values and do not change the grid', () => {
  const { c, values } = fixture()
  c.isDrawerSetToUpd = () => true; c.invoiceIdToUpd = () => 'invoice-number'
  c.discountPersistenceReady = true
  c.chargeItems = [{ id: 'charge', total: 3000, description: 'Procedure' }]
  c.drawerParams = { updateInvoiceMonto: () => { throw new Error('Do not update grid on failure') } }
  c.invoiceService = { savePendingDiscounts: () => rx.throwError(() => 'Failed') }
  values.discountType = 'amount'; values.discountAmount = 500
  c.loadMutableData(); c.flushPendingDiscountSave()
  assert.equal(c.pendingDiscountSave.payload.discountAmount, 500)
  assert.equal(values.discountAmount, 500)
})


test('acknowledging an earlier save preserves a newer local discount draft', () => {
  const map = new Map()
  const storage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }
  const { InvoiceDiscountDraft, discountDraftValues } = draftExports
  const baseline = discountDraftValues({})
  const first = new InvoiceDiscountDraft(storage, 'key', baseline)
  const saved = { ...baseline, discountType: 'amount', discountAmount: 500 }
  const newer = { ...saved, discountAmount: 750 }
  first.remember(saved)
  first.remember(newer)
  first.acknowledge(saved)
  assert.deepEqual(new InvoiceDiscountDraft(storage, 'key', saved).restore().values, newer)
  first.acknowledge(newer)
  assert.equal(map.size, 0)
})

test('checkout waits for the pending discount save before finalizing payment', () => {
  const { c, values } = fixture()
  c.isDrawerSetToUpd = () => true; c.invoiceIdToUpd = () => 'invoice-number'
  c.discountPersistenceReady = true
  c.chargeItems = [{ id: 'charge', total: 3000, description: 'Procedure' }]
  c.drawerParams = { updateInvoiceMonto() {} }
  const response = new rx.Subject()
  c.invoiceService = { savePendingDiscounts: () => response }
  let checkouts = 0
  c.completeExistingInvoice = () => { checkouts++ }
  values.discountType = 'amount'; values.discountAmount = 500
  c.loadMutableData(); c.onHandleSubmit()
  assert.equal(checkouts, 0)
  response.next({ amount: 2500 }); response.complete()
  assert.equal(checkouts, 1)
})
