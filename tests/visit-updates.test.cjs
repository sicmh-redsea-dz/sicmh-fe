const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const ts = require('typescript')
const rx = require('rxjs')

const load = (file, requireFn) => {
  const compiled = ts.transpileModule(readFileSync(resolve(__dirname, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText
  const exports = {}
  new Function('exports', 'require', compiled)(exports, requireFn)
  return exports
}

test('background checks skip hidden tabs, serialize requests, recover from errors and unsubscribe', () => {
  const tick = new rx.Subject(), focus = new rx.Subject(), visibility = new rx.Subject()
  global.window = {}; global.document = { hidden: false }
  const { watchVisitUpdates } = load('../src/app/dashboard/services/visits-service/visit-updates.ts', () => ({
    ...rx, interval: ms => { assert.equal(ms, 15000); return tick },
    fromEvent: (_target, event) => event === 'focus' ? focus : visibility,
  }))
  let calls = 0, response
  const values = []
  const subscription = watchVisitUpdates(() => { calls++; response = new rx.Subject(); return response }).subscribe(v => values.push(v))
  tick.next(); focus.next()
  assert.equal(calls, 1)
  response.error(new Error('Temporary failure'))
  document.hidden = true; visibility.next(); tick.next()
  assert.equal(calls, 1)
  document.hidden = false; visibility.next()
  assert.equal(calls, 2)
  response.next({ revision: 'new' }); response.complete()
  assert.deepEqual(values, [{ revision: 'new' }])
  subscription.unsubscribe(); tick.next(); focus.next()
  assert.equal(calls, 2)
  delete global.window; delete global.document
})

for (const page of ['visits-form-page/visits-form-page.component', 'visits-v2-form-page/visits-form-page-v2/visits-form-page-v2.component']) {
  test(`${page}: remote edits reload untouched forms and preserve unsaved local edits`, () => {
    const source = readFileSync(resolve(__dirname, '../src/app/dashboard/pages', page + '.ts'), 'utf8')
    const start = source.indexOf('    watchVisitUpdates(')
    const end = source.indexOf('\n    })', source.indexOf('.subscribe(latest =>', start)) + '\n    })'.length
    const compiled = ts.transpileModule(source.slice(start, end), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText
    const updates = new rx.Subject()
    let reloads = 0, disposals = 0
    const state = { route: { snapshot: { paramMap: { get: () => 'visit' } } },
      loadedRevision: 'old', loadedState: 'clean', currentEditState: () => 'clean',
      isSaving: false, loadingVisit: false,
      draft: { hasPendingChanges: false, dispose: () => { disposals++ } },
      handleSelectedVisit: () => { reloads++ } }
    new Function('watchVisitUpdates', 'takeUntilDestroyed', compiled).call(state, () => updates, () => x => x)
    updates.next({ id: 'visit', revision: 'new' })
    assert.equal(reloads, 1); assert.equal(disposals, 1)
    state.currentEditState = () => 'unsaved text'
    state.remoteVisitChanged = false
    updates.next({ id: 'visit', revision: 'newer' })
    assert.equal(state.remoteVisitChanged, true)
    assert.equal(reloads, 1)
    state.isSaving = true; state.remoteVisitChanged = false
    updates.next({ id: 'visit', revision: 'newest' })
    assert.equal(state.remoteVisitChanged, false)
  })
}
