import assert from 'node:assert/strict'
import { test } from 'node:test'
import './register-ts-imports.mjs'

const { ICON_NAMES, hasIcon } = await import('../src/lib/admin/icons.ts')

test('hasIcon reports known and unknown names', () => {
  assert.equal(hasIcon('dashboard'), true)
  assert.equal(hasIcon('definitely-not-an-icon'), false)
})

test('ICON_NAMES covers the nav + action vocabulary the admin needs', () => {
  const needed = [
    'dashboard', 'users', 'requests', 'content', 'sales', 'settings',
    'studio', 'calendar', 'radar', 'chart', 'link', 'search', 'bell',
    'plus', 'edit', 'trash', 'check', 'close', 'chevron', 'logout',
    'store', 'members', 'influencers', 'office', 'discount', 'brand', 'mail',
  ]
  for (const name of needed) {
    assert.ok(ICON_NAMES.includes(name), `ICON_NAMES must include "${name}"`)
    assert.equal(hasIcon(name), true, `hasIcon("${name}") must be true`)
  }
})

test('ICON_NAMES has no duplicates', () => {
  assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length)
})
