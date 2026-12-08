import assert from 'node:assert/strict'
import { test } from 'node:test'
import './register-ts-imports.mjs'

const { sortRows, cellDir } = await import('../src/lib/admin/table.ts')

test('cellDir detects Arabic vs Latin/number direction', () => {
  assert.equal(cellDir('محمد العتيبي'), 'rtl')
  assert.equal(cellDir('Ahmad'), 'ltr')
  assert.equal(cellDir('+96650'), 'ltr')
  assert.equal(cellDir('123'), 'ltr')
  assert.equal(cellDir('  ١٢٣'), 'ltr') // leading space then digits → ltr
})

test('sortRows orders ascending and descending without mutating input', () => {
  const rows = [{ n: 3, name: 'ج' }, { n: 1, name: 'أ' }, { n: 2, name: 'ب' }]
  const asc = sortRows(rows, 'n', 'asc')
  assert.deepEqual(asc.map(r => r.n), [1, 2, 3])
  const desc = sortRows(rows, 'n', 'desc')
  assert.deepEqual(desc.map(r => r.n), [3, 2, 1])
  // input untouched
  assert.deepEqual(rows.map(r => r.n), [3, 1, 2])
})

test('sortRows is stable for equal keys', () => {
  const rows = [{ k: 1, id: 'a' }, { k: 1, id: 'b' }, { k: 1, id: 'c' }]
  const out = sortRows(rows, 'k', 'asc')
  assert.deepEqual(out.map(r => r.id), ['a', 'b', 'c'])
})

test('sortRows compares Arabic strings', () => {
  const rows = [{ name: 'ياسر' }, { name: 'أحمد' }, { name: 'سعد' }]
  const out = sortRows(rows, 'name', 'asc')
  assert.equal(out[0].name, 'أحمد')
})
