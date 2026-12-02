import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
const source = readFileSync(new URL('../src/app/dashboard/helpers/pregnancy.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } }).outputText
const { estimatedDueDate } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
test('due dates handle leap years, year changes and invalid dates', () => {
  assert.equal(estimatedDueDate('2024-02-29'), '2024-12-05')
  assert.equal(estimatedDueDate('2026-12-02'), '2027-09-08')
  for (const value of ['', '2026-02-30', '02/12/2026', '2026-13-01']) assert.equal(estimatedDueDate(value), null)
})
