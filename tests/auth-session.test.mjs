import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import '@angular/compiler'
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { Router } from '@angular/router'
import { FormBuilder } from '@angular/forms'
import { of, Subject } from 'rxjs'
let source = ts.transpileModule(readFileSync(new URL('../src/app/auth/services/auth.service.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
}).outputText
source = source.replace(/import \{ environment \} from '[^']+';/, "const environment = { baseUrl: '/api' };")
source = source.replace(/import \{ AuthStatus \} from '[^']+';/, "const AuthStatus = { checking: 'checking', authenticated: 'authenticated', notAuthenticated: 'notAuthenticated' };")
source = source.replace(/import \{ getPermissionsForRoles \} from '[^']+';/, 'const getPermissionsForRoles = () => new Set();')
source = source.replace(/from '(@angular\/[^']+|rxjs)'/g, (_, name) => `from '${import.meta.resolve(name)}'`)
const { AuthService } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
const storage = () => { const map = new Map(); return { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k) } }
const setup = () => {
  const original = { window: globalThis.window, localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage }
  Object.assign(globalThis, { window: new EventTarget(), localStorage: storage(), sessionStorage: storage() })
  const http = { get: () => of({ user: { _id: 'u' } }), post: () => of({ user: { _id: 'u' }, token: 'new' }) }
  const router = { url: '/dashboard/visits/edit-visit/record-1', navigateByUrl: () => Promise.resolve(true) }
  const injector = createEnvironmentInjector([{ provide: HttpClient, useValue: http }, { provide: Router, useValue: router }])
  const auth = runInInjectionContext(injector, () => new AuthService())
  auth.setAuthentication({ _id: 'u', roles: [] }, 'original', 'TEST')
  return { auth, http, router, dispose() { injector.destroy(); Object.assign(globalThis, original) } }
}

test('expiration flushes recovery listeners and login ignores stale return URLs', () => {
  const s = setup()
  try {
    let atFlush
    window.addEventListener('session-ending', () => { atFlush = localStorage.getItem('token') })
    s.auth.expireSession()
    assert.equal(atFlush, 'original')
    assert.equal(localStorage.getItem('token'), null)
    s.auth.setAuthentication({ _id: 'other', permissions: ['dashboard.view'] }, 'other-token', 'TEST')
    assert.equal(s.auth.resumeUrl(), '/dashboard/main')
    s.auth.setAuthentication({ _id: 'u', permissions: ['dashboard.view'] }, 'new-token', 'OTHER')
    assert.equal(s.auth.resumeUrl(), '/dashboard/main')
    s.auth.setAuthentication({ _id: 'u', permissions: ['dashboard.view'] }, 'new-token', 'TEST')
    sessionStorage.setItem('sessionReturn', JSON.stringify({ url: s.router.url, userId: 'u', tenant: 'TEST' }))
    assert.equal(s.auth.resumeUrl(), '/dashboard/main')
    assert.equal(sessionStorage.getItem('sessionReturn'), null)
  } finally { s.dispose() }
})

test('landing page follows available permissions and terminates safely with no access', () => {
  const s = setup()
  try {
    for (const [permissions, expected] of [
      [['dashboard.view', 'schedule.read'], 'main'],
      [['schedule.read', 'patients.read'], 'appointments'],
      [['patients.read'], 'patients'],
      [['invoice.read'], 'income/billings'],
      [['settings.profile.read'], 'settings/my-profile'],
      [[], 'no-access'],
    ]) {
      s.auth.setAuthentication({ _id: 'u', permissions }, 'token', 'TEST')
      assert.equal(s.auth.resumeUrl(), `/dashboard/${expected}`)
    }
  } finally { s.dispose() }
})

let guardSource = ts.transpileModule(readFileSync(new URL('../src/app/auth/guards/permissions.guard.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText
guardSource = guardSource.replace(/import \{ AuthService \} from '[^']+';/, 'const AuthService = globalThis.__guardAuthToken;')
guardSource = guardSource.replace(/import \{ AuthStatus \} from '[^']+';/, "const AuthStatus = { checking: 'checking', authenticated: 'authenticated' };")
guardSource = guardSource.replace(/from '(@angular\/[^']+|rxjs)'/g, (_, name) => `from '${import.meta.resolve(name)}'`)
globalThis.__guardAuthToken = AuthService
const { permissionsGuard } = await import(`data:text/javascript;base64,${Buffer.from(guardSource).toString('base64')}`)
delete globalThis.__guardAuthToken

let loginSource = ts.transpileModule(readFileSync(new URL('../src/app/auth/pages/login-page/login-page.component.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
}).outputText
loginSource = loginSource.replace(/import \{ AuthService \} from '[^']+';/, 'const AuthService = globalThis.__loginAuthToken;')
loginSource = loginSource.replace(/import Swal from 'sweetalert2';/, 'const Swal = { fire: () => Promise.resolve() };')
loginSource = loginSource.replace(/import \{ formatApiError \} from '[^']+';/, 'const formatApiError = () => "Error";')
loginSource = loginSource.replace(/from '(@angular\/[^']+|rxjs)'/g, (_, name) => `from '${import.meta.resolve(name)}'`)
globalThis.__loginAuthToken = AuthService
const { LoginPageComponent } = await import(`data:text/javascript;base64,${Buffer.from(loginSource).toString('base64')}`)
delete globalThis.__loginAuthToken

test('login blocks repeated submissions through authentication and navigation, then allows retry on error', async () => {
  let calls = 0, finishNavigation
  let request = new Subject()
  const injector = createEnvironmentInjector([
    { provide: FormBuilder, useValue: new FormBuilder() },
    { provide: AuthService, useValue: { login: () => { calls++; return request }, resumeUrl: () => '/dashboard/appointments' } },
    { provide: Router, useValue: { navigateByUrl: () => new Promise(resolve => { finishNavigation = resolve }) } },
  ])
  try {
    const page = runInInjectionContext(injector, () => new LoginPageComponent())
    page.submit()
    assert.equal(calls, 0)
    assert.equal(page.isSubmitting, false)
    page.loginForm.setValue({ email: 'user@example.com', password: 'password', codigoEmpresa: 'TEST' })
    page.submit(); page.submit()
    assert.equal(calls, 1)
    assert.equal(page.isSubmitting, true)
    request.next(true); request.complete()
    page.submit()
    assert.equal(calls, 1)
    finishNavigation(true)
    await Promise.resolve()
    assert.equal(page.isSubmitting, false)
    request = new Subject()
    page.submit()
    request.error(new Error('Rejected'))
    assert.equal(page.isSubmitting, false)
    request = new Subject()
    page.submit()
    assert.equal(calls, 3)
    request.error(new Error('Rejected again'))
  } finally { injector.destroy() }
})

test('blocked dashboard redirects to an allowed page or no-access instead of itself', () => {
  const s = setup()
  const injector = createEnvironmentInjector([
    { provide: AuthService, useValue: s.auth },
    { provide: Router, useValue: { parseUrl: url => url } },
  ])
  try {
    const evaluate = data => runInInjectionContext(injector, () => permissionsGuard({ data }))
    s.auth.setAuthentication({ _id: 'u', permissions: ['schedule.read'] }, 'token', 'TEST')
    assert.equal(evaluate({ permissions: ['dashboard.view'] }), '/dashboard/appointments')
    assert.equal(evaluate({ anyPermissions: ['invoice.read', 'patients.read'] }), '/dashboard/appointments')
    assert.equal(evaluate({ permissions: ['schedule.read'] }), true)
    s.auth.setAuthentication({ _id: 'u', permissions: [] }, 'token', 'TEST')
    assert.equal(evaluate({ permissions: ['dashboard.view'] }), '/dashboard/no-access')
    assert.equal(evaluate({}), true)
  } finally { injector.destroy(); s.dispose() }
})

test('late authentication and renewal responses cannot resurrect a logged-out or replaced session', () => {
  const s = setup()
  try {
    const check = new Subject(), renewal = new Subject()
    s.http.get = () => check; s.http.post = () => renewal
    s.auth.checkAuthStatus().subscribe()
    s.auth.renewSession().subscribe()
    s.auth.logout()
    check.next({ user: { _id: 'u', roles: [] } })
    renewal.next({ user: { _id: 'u', roles: [] }, token: 'resurrected' })
    assert.equal(localStorage.getItem('token'), null)
    assert.equal(s.auth.currentUser(), null)
    check.complete(); renewal.complete()
  } finally { s.dispose() }
})
