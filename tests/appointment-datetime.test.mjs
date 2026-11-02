import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

process.env.TZ = 'America/Tegucigalpa'
const source = readFileSync(new URL('../src/app/dashboard/services/scheduling-service/appointment-datetime.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022,
} }).outputText
const { appointmentDayRange, toAppointmentLocalInput, toAppointmentInstant } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)

test('selected day includes exactly the appointments counted on the local calendar day', () => {
  const { start, end } = appointmentDayRange('2026-10-29')
  assert.equal(start, '2026-10-29T06:00:00.000Z')
  assert.equal(end, '2026-10-30T06:00:00.000Z')
  const appointments = [
    '2026-10-29T04:44:00.000Z', // Previous local day: excluded from the 29th.
    '2026-10-29T06:00:00.000Z',
    '2026-10-29T08:00:00.000Z',
    '2026-10-30T05:59:59.999Z',
    '2026-10-30T06:00:00.000Z', // Next local day: exclusive end.
  ]
  const list = appointments.filter(value => value >= start && value < end)
  const calendar = appointments.filter(value => toAppointmentLocalInput(value).startsWith('2026-10-29'))
  assert.deepEqual(list, calendar)
  assert.equal(list.length, 3)
})

test('editing and saving preserves the scheduled local appointment time', () => {
  const scheduled = '2026-10-29T14:30:00.000Z'
  assert.equal(toAppointmentLocalInput(scheduled), '2026-10-29T08:30')
  assert.equal(toAppointmentInstant('2026-10-29T08:30'), scheduled)
  assert.equal(toAppointmentInstant(toAppointmentLocalInput(scheduled)), scheduled)
  assert.equal(toAppointmentLocalInput(''), '')
  assert.equal(toAppointmentInstant(''), '')
})

test('day boundaries work across month and year changes', () => {
  assert.equal(appointmentDayRange('2026-12-31').end, '2027-01-01T06:00:00.000Z')
  assert.equal(appointmentDayRange('2026-10-31').end, '2026-11-01T06:00:00.000Z')
})
