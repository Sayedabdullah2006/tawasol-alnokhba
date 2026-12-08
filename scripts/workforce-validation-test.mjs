import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const source = await readFile('src/lib/workforce/validation.ts', 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const { dateField, ibanField, employeeFields, uuid, textField } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`)
assert.equal(dateField('2024-02-29'), '2024-02-29')
assert.throws(() => dateField('2026-02-29'))
assert.throws(() => dateField('2026-02-31'))
assert.throws(() => dateField('2026-00-01'))
assert.throws(() => dateField('16/09/2026'))
assert.equal(dateField('', true), null)
assert.throws(() => dateField(''))
assert.equal(ibanField('SA0380000000608010167519'), 'SA0380000000608010167519')
assert.throws(() => ibanField('SA0380000000608010167510'))
assert.throws(() => ibanField('invalid'))
assert.throws(() => uuid('x'))
assert.equal(textField('  الرياض  ', 'city'), 'الرياض')
assert.throws(() => employeeFields({ full_name: 'موظف اختبار', start_date: '2026-09-16', contract_end: '2026-09-15', contract_type: 'full_time' }))
console.log('13 validation assertions passed')
