import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
async function load(name) {
  const source = readFileSync(new URL(`../src/app/dashboard/helpers/${name}.ts`, import.meta.url), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022 } }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
}
const { specialtyPresentation } = await load('specialty-field-presentation')
const { upgradeSpecialty, obstetricUltrasoundFields } = await load('specialty-template-revisions')
test('counts, decimal measurements, dates and narratives have appropriate controls', () => {
  assert.deepEqual(specialtyPresentation('hijos_vivos'), { type: 'number', size: 'compact', step: '1' })
  assert.equal(specialtyPresentation('longitud_cervical').step, 'any')
  assert.equal(specialtyPresentation('presion_intraocular_ojo_derecho').type, 'number')
  assert.equal(specialtyPresentation('fecha_de_lesion').type, 'date')
  assert.equal(specialtyPresentation('agudeza_visual_ojo_derecho').type, 'text')
  assert.equal(specialtyPresentation('riesgos_obstetricos_identificados').type, 'textarea')
})
test('historical templates gain all new fields exactly once without losing existing definitions', () => {
  const old = { code: 'ginecologia_y_obstetricia', sections: [{ code: 'historia', name: 'Historia', fields: [{ code: 'old', label: 'Original' }] }] }
  const upgraded = upgradeSpecialty(old)
  assert.equal(old.sections.length, 1)
  assert.equal(obstetricUltrasoundFields.length, 7)
  assert.deepEqual(upgradeSpecialty(upgraded), upgraded)
  assert.deepEqual(upgraded.sections[0], old.sections[0])
})
