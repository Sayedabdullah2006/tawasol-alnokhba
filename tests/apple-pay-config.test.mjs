import test from 'node:test'
import assert from 'node:assert/strict'
import { getPaymentMethods, APPLE_PAY_CONFIG } from '../src/lib/moyasar.ts'

test('Apple Pay is offered together with cards', () => {
  assert.deepEqual(getPaymentMethods(), ['applepay', 'creditcard'])
})

test('Apple Pay carries every field the Moyasar form requires', () => {
  assert.equal(APPLE_PAY_CONFIG.country, 'SA')
  assert.ok(APPLE_PAY_CONFIG.label.trim())
  assert.equal(APPLE_PAY_CONFIG.validate_merchant_url, 'https://api.moyasar.com/v1/applepay/initiate')
})
