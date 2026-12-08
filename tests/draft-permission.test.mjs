import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import '@angular/compiler'
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core'
import { Subject } from 'rxjs'
const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
}).outputText
const url = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
const draftUrl = url(compile('../src/app/shared/services/form-draft.ts').replace(/from 'rxjs'/g, `from '${import.meta.resolve('rxjs')}'`))
let source = compile('../src/app/shared/services/form-draft.service.ts')
source = source.replace(/import \{ AuthService \} from '[^']+';/, "const AuthService = 'DraftAuth';")
source = source.replace(/import Swal from '[^']+';/, "const Swal = { fire: async () => { throw new Error('Unexpected recovery prompt'); } };")
source = source.replace(/from '\.\/form-draft'/, `from '${draftUrl}'`)
source = source.replace(/from '(@angular\/[^']+|rxjs)'/g, (_, name) => `from '${import.meta.resolve(name)}'`)
const { FormDraftService } = await import(url(source))

test('outpatient permission gates all draft storage and overrides the removed browser checkbox preference', () => {
  const original = { localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage,
    window: globalThis.window, document: globalThis.document }
  let allowed = false, reads = 0, writes = 0
  const values = new Map(), changes = new Subject(), cleanup = []
  const auth = { currentUser: () => ({ _id: 'doctor' }), hasPermission: permission => {
    assert.equal(permission, 'visits.outpatient.drafts'); return allowed
  } }
  const injector = createEnvironmentInjector([{ provide: 'DraftAuth', useValue: auth }])
  try {
    globalThis.window = new EventTarget(); globalThis.document = new EventTarget()
    globalThis.localStorage = { getItem: key => key === 'codigoEmpresa' ? 'TENANT' : 'false', setItem() {} }
    globalThis.sessionStorage = { getItem: key => { reads++; return values.get(key) ?? null },
      setItem: (key, value) => { writes++; values.set(key, value) }, removeItem: key => values.delete(key) }
    const service = runInInjectionContext(injector, () => new FormDraftService())
    let notes = ''
    const options = { scope: 'visit:visits:record', changes, snapshot: () => ({ notes }), restore() {},
      requiredPermission: 'visits.outpatient.drafts', destroyRef: { onDestroy: callback => cleanup.push(callback) } }
    assert.equal(service.open(options), undefined); assert.equal(reads, 0); assert.equal(writes, 0)
    allowed = true
    const draft = service.open(options)
    assert.equal(draft.autoSave, true, 'administrator permission determines behavior, not old checkbox storage')
    notes = 'Private'; changes.next(); draft.flush(true); assert.equal(writes, 1)
    allowed = false; notes = 'After revocation'; changes.next(); draft.flush(true); assert.equal(writes, 1)
    for (const close of cleanup) close()
  } finally { injector.destroy(); Object.assign(globalThis, original) }
})
