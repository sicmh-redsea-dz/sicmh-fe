import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../src/app/dashboard/services/visits-service/visit-tabs.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText
const { VisitTabs } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('tabs detect matching consultations, announce saves without clinical data, and remove closed or expired peers', () => {
  const original = { BroadcastChannel: globalThis.BroadcastChannel, window: globalThis.window,
    setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, now: Date.now }
  const channels = new Set(), timers = new Set(), messages = []
  let now = 1000, firstCount = 0, secondCount = 0, otherCount = 0, saves = 0
  class Channel {
    constructor(name) { this.name = name; channels.add(this) }
    postMessage(message) {
      messages.push(message)
      for (const peer of channels) if (peer !== this && peer.name === this.name) peer.onmessage?.({ data: message })
    }
    close() { channels.delete(this) }
  }
  let first, second, other
  try {
    globalThis.BroadcastChannel = Channel; globalThis.window = new EventTarget()
    globalThis.setInterval = fn => { timers.add(fn); return fn }; globalThis.clearInterval = fn => timers.delete(fn)
    Date.now = () => now
    window.addEventListener('visit-saved', () => saves++)
    first = new VisitTabs('tenant:visit', count => firstCount = count)
    second = new VisitTabs('tenant:visit', count => secondCount = count)
    other = new VisitTabs('otherTenant:visit', count => otherCount = count)
    assert.equal(firstCount, 1); assert.equal(secondCount, 1); assert.equal(otherCount, 0)
    first.saved(); assert.equal(saves, 1)
    assert.ok(messages.every(message => Object.keys(message).sort().join(',') === 'id,type'))
    second.close(); assert.equal(firstCount, 0)
    // Simulate an ungracefully terminated peer. Expiry must not depend on a leave event.
    const crash = new Channel('medit-edit:tenant:visit'); crash.postMessage({ id: 'crashed', type: 'present' })
    assert.equal(firstCount, 1); now += 17000
    for (const tick of timers) tick()
    assert.equal(firstCount, 0)
    assert.equal(otherCount, 0)
  } finally {
    first?.close(); second?.close(); other?.close()
    globalThis.BroadcastChannel = original.BroadcastChannel; globalThis.window = original.window
    globalThis.setInterval = original.setInterval; globalThis.clearInterval = original.clearInterval; Date.now = original.now
  }
})
