import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../src/app/dashboard/helpers/visits-form/visit-patch.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText
const { buildVisitPatch } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
const revisions = { '@context': 'context', '@empty': 'empty', notes: 'notes', 'specialty.code': 'specialty',
  'specialty.values.answer': 'answer', 'expediente.standard.currentIllness': 'history' }
const form = { notes: 'Initial', pressure: '120/80', date: '2026-12-08T10:00', stockItems: [{ id: 'a', qty: 1 }],
  expediente: { standard: { currentIllness: 'Initial illness', physicalExam: 'Normal' }, module: { followUpPlan: 'Review' } } }
const baseline = JSON.stringify({ form, specialty: 'general', specialtyValues: { answer: 'Initial answer', other: 'Other' } })

test('one field edit sends only that field, excluding unchanged dates and inventory location metadata', () => {
  const patch = buildVisitPatch({ ...form, origin: 'visits', notes: 'Changed', date: '2026-12-08',
    stockItems: [{ id: 'a', qty: 1, subinventoryId: 'main' }] }, baseline, revisions)
  assert.deepEqual(patch, { origin: 'visits', notes: 'Changed', expectedFields: { '@context': 'context', notes: 'notes' } })
})
test('clinical sections and specialty answers are patched individually, including explicit clears', () => {
  const patch = buildVisitPatch({ ...form, expediente: { standard: { ...form.expediente.standard, currentIllness: '' }, module: form.expediente.module },
    specialty: { code: 'general', values: { answer: null, other: 'Other' } } }, baseline, revisions)
  assert.deepEqual(patch.expediente, { standard: { currentIllness: '' } })
  assert.deepEqual(patch.specialty, { code: 'general', values: { answer: null } })
  assert.equal(patch.expectedFields['specialty.values.answer'], 'answer')
  assert.equal(patch.notes, undefined)
})
test('legacy drafts retain strict whole-record behavior and real inventory changes remain explicit', () => {
  const payload = { ...form, notes: 'Changed' }
  assert.equal(buildVisitPatch(payload, baseline), payload)
  const patch = buildVisitPatch({ ...form, stockItems: [{ id: 'a', qty: 2 }] }, baseline, revisions)
  assert.deepEqual(patch.stockItems, [{ id: 'a', qty: 2 }])
})


test('unchanged surgery timestamps do not become edits merely because the API uses ISO format', () => {
  const localTime = '2026-12-08T10:30'
  const base = JSON.stringify({ form: { expediente: { module: { surgeryStart: localTime } } } })
  const patch = buildVisitPatch({ expediente: { module: { surgeryStart: new Date(localTime).toISOString() } } }, base, revisions)
  assert.equal(patch.expediente, undefined)
})

test('malformed draft baselines fall back to strict whole-record saves', () => {
  const payload = { notes: 'Retain my text' }
  assert.equal(buildVisitPatch(payload, '{broken', revisions), payload)
  assert.equal(buildVisitPatch(payload, 'null', revisions), payload)
})

const comparisonSource = readFileSync(new URL('../src/app/dashboard/helpers/visits-form/visit-comparison.ts', import.meta.url), 'utf8')
const comparisonCompiled = ts.transpileModule(comparisonSource, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText
const { compareVisit } = await import(`data:text/javascript;base64,${Buffer.from(comparisonCompiled).toString('base64')}`)
test('review presents clinical sections, vitals and specialty conflicts with matching input paths', () => {
  const rows = compareVisit({ notes: 'Mine', weight: 75, date: '2026-12-08',
    expediente: { standard: { currentIllness: 'My history' }, module: { followUpPlan: 'My plan' } } },
    { notes: 'Saved', weight: 70, lastVisitDate: '2026-12-08T00:00:00.000Z', specialty: { code: 'general', values: { answer: 'Saved answer' } },
      expediente: { standard: { currentIllness: 'Saved history' }, module: { followUpPlan: 'Saved plan' } } },
    { code: 'general', sections: [{ fields: [{ code: 'answer', label: 'Clinical answer' }] }] }, { answer: 'My answer' })
  for (const path of ['notes', 'weight', 'expediente.standard.currentIllness', 'expediente.module.followUpPlan', 'specialty.values.answer']) {
    assert.ok(rows.some(row => row.path === path), path)
  }
  assert.ok(!rows.some(row => row.path === 'date'))
})
