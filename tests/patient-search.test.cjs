const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve, dirname } = require('node:path')
const Module = require('node:module')
const { test } = require('node:test')
const rx = require('rxjs')
const { TestScheduler } = require('rxjs/testing')
const ts = require('typescript')
for (const page of ['visits-form-page/visits-form-page.component','visits-v2-form-page/visits-form-page-v2/visits-form-page-v2.component','beds-management-page/beds-management-page.component','or-rooms-management-page/or-rooms-management-page.component']) {
 test(`${page}: slow typing opens results and recovers after errors`, () => {
 const source = readFileSync(resolve(__dirname, '../src/app/dashboard/pages', page + '.ts'), 'utf8')
 const start = source.indexOf('    this.patientSearchControl.valueChanges.pipe(')
 const end = source.indexOf('\n    })', source.indexOf(').subscribe({', start)) + '\n    })'.length
 new TestScheduler((a,b) => assert.deepEqual(a,b)).run(({ hot, flush }) => {
  const state = { patientSearchControl: { valueChanges: hot('a 299ms b 299ms c', { a:'J', b:'Ju', c:'Juan' }) },
   patientFocused: false, visitForm: { get: () => ({ setValue() {} }) }, assignmentForm: { get: () => ({ setValue() {} }) },
   visitsService: { searchPatients: term => term === 'Ju' ? rx.throwError(() => 'temporary') : rx.of([{ id:'new-patient', name:term }]) } }
  // Exercise the actual template focus binding and handler before typing.
  const template = readFileSync(resolve(__dirname, '../src/app/dashboard/pages', page + '.html'), 'utf8')
  const patientInput = template.match(/<input\b[^>]*\[formControl\]="patientSearchControl"[^>]*>/s)[0]
  const focus = patientInput.match(/\(focus\)="([^"]+)"/)[1]
  const handler = source.match(/public handlePatFocus\(\)\s*\{([^}]+)\}/)[1]
  state.handlePatFocus = new Function(handler)
  new Function('with (this) { ' + focus + ' }').call(state)
  const names = ['tap','debounceTime','distinctUntilChanged','filter','switchMap','of','map','catchError','takeUntilDestroyed']
  new Function(...names, ts.transpileModule(source.slice(start,end), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText).call(state, ...names.map(n => n === 'takeUntilDestroyed' ? () => x => x : rx[n]))
  flush()
  assert.equal(state.showPatDropdown, true)
  assert.equal(state.isPatLoading, false)
  assert.equal(state.patientSearchError, '')
  assert.equal(state.searchPatResults[0].name, 'Juan')
 })
 })
}
const filename = resolve(__dirname, '../src/app/dashboard/services/visits-service/visits.service.ts')
const loaded = new Module(filename, module)
loaded.filename = filename
loaded.paths = Module._nodeModulePaths(dirname(filename))
let http
loaded.require = name => name === '@angular/core' ? {
 Injectable: () => x => x, inject: () => http, signal: value => ({ asReadonly: () => () => value }), computed: fn => fn,
} : name === '@angular/common/http' ? {
 HttpParams: class { set() { return this } }, HttpHeaders: class { set() { return this } },
} : name.includes('environments/environment') ? { environment: { baseUrl: 'https://test' } }
 : name.includes('utils/api-error') ? { formatApiError: e => e } : require(name)
loaded._compile(ts.transpileModule(readFileSync(filename,'utf8'), { compilerOptions: {
 module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators:true,
} }).outputText, filename)
test('repeating a search fetches newly created patients instead of cached empty results', () => {
 let patients = [], requests = 0
 http = { get: url => url.endsWith('/doctors') ? rx.of({ data: { doctors: [] } }) :
 rx.defer(() => { requests++; return rx.of({body: { data: {patients} }, headers: {get: () => null} }) }) }
 const service = new loaded.exports.VisitsService()
 service.searchPatients('Juan').subscribe(results => assert.deepEqual(results, []))
 patients = [{id:'new', name:'Juan Perez'}]
 service.searchPatients('Juan').subscribe(results => assert.deepEqual(results, patients))
 assert.equal(requests, 2)
})
