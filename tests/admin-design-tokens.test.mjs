import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8')

test('globals.css defines the new additive admin tokens', () => {
  const required = [
    '--surface', '--surface-2', '--canvas',
    '--success', '--warning', '--danger', '--info',
    '--radius-sm', '--radius-md', '--radius-lg', '--radius-xl',
    '--shadow-sm', '--shadow-md', '--shadow-lg',
  ]
  for (const token of required) {
    assert.ok(css.includes(token), `missing token ${token}`)
  }
})

test('globals.css exposes new tokens as Tailwind color aliases', () => {
  for (const alias of ['--color-surface', '--color-surface-2', '--color-success', '--color-warning', '--color-danger', '--color-info']) {
    assert.ok(css.includes(alias), `missing color alias ${alias}`)
  }
})

test('globals.css keeps the legacy brand tokens unchanged', () => {
  for (const token of ['--dark', '--gold', '--green', '--cream', '--muted', '--border']) {
    assert.ok(css.includes(token), `legacy token ${token} must remain`)
  }
  assert.ok(css.includes('#0E2855'), 'navy --dark value must remain')
  assert.ok(css.includes('#C9A961'), 'gold value must remain')
})
