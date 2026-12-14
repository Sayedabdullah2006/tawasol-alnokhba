import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import './register-ts-imports.mjs'
const {isAdminChrome} = await import('../src/lib/admin/chrome.ts')
const read = name => readFile(new URL('../src/' + name, import.meta.url), 'utf8')

test('team portal is independent from the main admin desktop and mobile menus', async () => {
  const shell = await read('components/workforce/AdminAreaShell.tsx')
  assert.match(shell,/if \(!isAdminChrome\(pathname\)\) return children;/)
  assert.equal(isAdminChrome('/admin/workforce/employees/42'), false)
  assert.equal(isAdminChrome('/admin/workforce/sales/quotes/123'), false)
  assert.equal(isAdminChrome('/admin/workforce-other'), true)
  const layout = await read('app/admin/layout.tsx')
  assert.equal(layout.match(/href: '\/admin\/workforce/g)?.length,1)
  assert.ok(layout.includes("href: '/admin/workforce', label: 'إدارة الموظفين'"))
})

test('manager navigation stays behind the role guard and retains every team destination', async () => {
  const layout = await read('app/admin/workforce/layout.tsx')
  assert.match(layout, /actor\.role !== "admin"[\s\S]+<AdminNavigation \/>/)
  const nav = await read('components/workforce/AdminNavigation.tsx')
  assert.match(nav,/portal-dock employee-dock/)
  for(const route of ['','/sales','/tasks','/meetings','/employees','/people','/attendance','/payroll','/approvals','/knowledge']) {
    assert.ok(nav.includes('"/admin/workforce' + route + '"'), route)
  }
  assert.ok((await read('app/employee/layout.tsx')).includes('<EmployeeNavigation />'))
})
