import assert from 'node:assert/strict'
import { test } from 'node:test'
import './register-ts-imports.mjs'

const { statusToPill } = await import('../src/lib/admin/status.ts')

test('statusToPill reuses the authoritative admin label', () => {
  assert.equal(statusToPill('completed').label, 'مكتمل')
  assert.equal(statusToPill('pending').label, 'بانتظار المراجعة')
})

test('statusToPill derives tone from the authoritative color', () => {
  const cases = {
    completed: 'success', // green
    paid: 'info',         // cyan
    approved: 'info',     // cyan
    quoted: 'info',       // blue
    content_review: 'info', // purple
    pending: 'warning',   // yellow
    in_progress: 'warning', // orange
    rejected: 'danger',   // red
    client_rejected: 'danger', // red
    refunded: 'neutral',  // gray
    cancelled: 'neutral', // gray
  }
  for (const [status, tone] of Object.entries(cases)) {
    assert.equal(statusToPill(status).tone, tone, `${status} → ${tone}`)
  }
})

test('statusToPill falls back to neutral with the raw value for unknown status', () => {
  const r = statusToPill('totally_unknown_state')
  assert.equal(r.tone, 'neutral')
  assert.equal(r.label, 'totally_unknown_state')
})
