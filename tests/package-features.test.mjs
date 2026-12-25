import test from 'node:test'
import assert from 'node:assert/strict'
import { packageFeatures } from '../src/lib/package-features.ts'
import { packageBenefits } from '../src/lib/individual-package-benefits.ts'

test('every included benefit of every package is listed', () => {
  for (let index = 0; index < 5; index++) {
    const benefits = packageBenefits(index)
    const expected = benefits.filter(b => b.included && b.id !== 'purpose').map(b => b.id)
    const features = packageFeatures({ benefits })
    assert.deepEqual(features.map(f => f.id), expected)
    assert.ok(features.every(f => f.label.trim()))
  }
})

test('text revised by the admin is shown as written', () => {
  const [feature] = packageFeatures({ benefits: [{ id: 'new_one', label: 'ميزة جديدة', value: 'قيمة خاصة', included: true }] })
  assert.deepEqual(feature, { id: 'new_one', label: 'ميزة جديدة', value: 'قيمة خاصة' })
})

test('fixed channels are named, and a plain "included" value is not repeated', () => {
  const features = packageFeatures({
    channels: ['x', 'li'],
    benefits: [
      { id: 'channels', label: 'القنوات المشمولة', value: 'كل القنوات', included: true },
      { id: 'mention', label: 'الإشارة إلى حساب العميل', value: 'مشمول', included: true },
    ],
  })
  assert.equal(features[0].value, 'X، LinkedIn')
  assert.equal(features[1].value, null)
})
