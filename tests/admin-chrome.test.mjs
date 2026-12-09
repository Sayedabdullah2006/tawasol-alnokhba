import assert from 'node:assert/strict'
import { test } from 'node:test'
import './register-ts-imports.mjs'

const { isAdminChrome } = await import('../src/lib/admin/chrome.ts')

test('isAdminChrome is true for admin routes except workforce', () => {
  assert.equal(isAdminChrome('/admin'), true)
  assert.equal(isAdminChrome('/admin/requests'), true)
  assert.equal(isAdminChrome('/admin/studio'), true)
  assert.equal(isAdminChrome('/admin/requests/42'), true)
})

test('isAdminChrome is false for workforce, employee, and public routes', () => {
  assert.equal(isAdminChrome('/admin/workforce'), false)
  assert.equal(isAdminChrome('/admin/workforce/tasks'), false)
  assert.equal(isAdminChrome('/employee'), false)
  assert.equal(isAdminChrome('/'), false)
  assert.equal(isAdminChrome('/dashboard'), false)
  assert.equal(isAdminChrome('/checkout/partner'), false)
})
