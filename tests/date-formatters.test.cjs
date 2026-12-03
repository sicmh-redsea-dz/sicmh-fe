const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const ts = require('typescript')
const source = readFileSync(resolve(__dirname, '../src/app/shared/utils/date-formatters.ts'), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const loaded = { exports: {} }
new Function('module', 'exports', compiled)(loaded, loaded.exports)
const { formatIncomingData } = loaded.exports

test('patient grid continues formatting rows with missing and invalid birth dates', () => {
  const birthDates = [null, '1990-04-15T00:00:00.000Z', undefined, '', 'invalid', new Date(NaN), '1985-12-03']
  assert.deepEqual(birthDates.map(formatIncomingData), ['\u2014', '1990-04-15', '\u2014', '\u2014', '\u2014', '\u2014', '1985-12-03'])
})

test('valid Date objects display the local calendar date', () => {
  assert.equal(formatIncomingData(new Date(1990, 3, 15)), '1990-04-15')
})
