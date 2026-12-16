import './helpers/register-ts.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

registerHooks({
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, context)
    const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
  resolve(specifier, context, next) {
    return next(specifier.startsWith('@/') ? new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href : specifier, context)
  },
})

const { campaignPackagePrice, campaignPackages } = await import('../src/lib/catalog/campaign.ts')
const { initialCatalog } = await import('../src/lib/catalog/defaults.ts')

test('campaigns use enabled catalog packages suitable for multiple posts', () => {
  const catalog = initialCatalog()
  catalog.packages.find(pkg => pkg.id === 'v2_reach').enabled = false
  assert.deepEqual(campaignPackages(catalog).map(pkg => pkg.id), ['v2_basic', 'v2_presence', 'v2_elite'])
})

test('campaign prices honor each news rate and package override before discounting the service', () => {
  const catalog = initialCatalog()
  const pkg = campaignPackages(catalog).find(pkg => pkg.id === 'v2_elite')
  pkg.categoryPrices = { books: 1500 }
  pkg.surcharge = 1000
  const rate = catalog.newsRates.find(rate => rate.key === 'competitions:international:first')
  rate.price = 1234.56
  assert.deepEqual(campaignPackagePrice(catalog, pkg, [
    { category: 'books', subOption: null },
    { category: 'competitions', subOption: JSON.stringify({ subcategory: 'international', position: 'first' }) },
  ]), {
    beforeCampaignDiscount: 373456,
    campaignDiscount: 94037,
    advertising: 60000,
    subtotal: 279419,
  })
})

test('campaigns wait for a recognized rate for all posts and retain the existing Other base rate', () => {
  const catalog = initialCatalog()
  const pkg = campaignPackages(catalog).find(pkg => pkg.id === 'v2_basic')
  assert.throws(() => campaignPackagePrice(catalog, pkg, [{ category: '', subOption: null }]), /INVALID_CATEGORY/)
  assert.equal(campaignPackagePrice(catalog, pkg, [{ category: 'Others', subOption: null }]).beforeCampaignDiscount, 99900)
})

test('publication requests save catalog prices, channels and at most one video design fee outside Elite', async () => {
  const { default: fs } = await import('node:fs')
  const { NextResponse } = await import('next/server.js')
  const catalog = { ...initialCatalog(), version: 'test-catalog' }
  const realModules = Object.fromEntries(await Promise.all(
    ['catalog/model', 'catalog/campaign', 'individual-news', 'individual-packages', 'constants', 'auto-quote']
      .map(async name => ['@/lib/' + name, await import('../src/lib/' + name + '.ts')]),
  ))
  const publisher = { x_followers: 1, li_followers: 1, ig_followers: 1, tk_followers: 1 }
  let inserted
  const db = {
    from(table) {
      if (table === 'influencers') {
        const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: publisher }) }
        return query
      }
      assert.equal(table, 'publish_requests')
      const query = {
        select: () => query, eq: () => query, in: () => query,
        limit: async () => ({ data: [] }),
        insert: row => { inserted = row; return query },
        single: async () => ({ data: { id: 'request-1', request_number: 1 } }),
      }
      return query
    },
  }
  const modules = {
    ...realModules,
    'next/server': { NextResponse },
    '@/lib/catalog/server': { getPublishedCatalog: async () => catalog },
    '@/lib/sso': { validSsoOrigin: () => true },
    '@/lib/supabase-server': {
      createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) } }),
      createServiceRoleClient: async () => db,
    },
    '@/lib/utils': { generateRequestNumber: String },
    '@/lib/email': {},
    '@/lib/request-attachments': { normalizeImageUrls: () => [], normalizeSupportingDocuments: () => [] },
    '@/lib/request-recovery': {},
  }
  const source = fs.readFileSync(new URL('../src/app/api/submit-request/route.ts', import.meta.url), 'utf8')
  const handler = {}
  new Function('require', 'exports', ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText)(name => { assert.ok(name in modules, name); return modules[name] }, handler)
  const posts = [{ category: 'books', title: 'A' }, { category: 'graduation', title: 'B' }]
  const body = { request_type: 'campaign', client_type: 'individual', catalog_version: catalog.version,
    selected_package: 'v2_reach', channels: ['x', 'li'], influencer_id: 'publisher', campaign_posts: posts }
  const submit = overrides => handler.POST(new Request('https://nukhba.media/api/submit-request', {
    method: 'POST', body: JSON.stringify({ ...body, ...overrides }),
  }))
  assert.equal((await submit({ catalog_version: 'old' })).status, 409)
  assert.equal((await submit({ selected_package: 'pro' })).status, 400)
  assert.equal((await submit({ selected_package: 'v2_career' })).status, 400)
  assert.equal((await submit({ channels: ['x'] })).status, 400)
  assert.equal(inserted, undefined)

  const result = await submit()
  assert.equal(result.status, 200)
  const price = campaignPackagePrice(catalog, campaignPackages(catalog).find(pkg => pkg.id === 'v2_reach'), posts)
  assert.equal((await result.json()).quotedTotal, price.subtotal / 100)
  assert.equal(inserted.final_total, price.subtotal / 100)
  assert.equal(inserted.campaign_subtotal, price.beforeCampaignDiscount / 100)
  assert.deepEqual(inserted.channels, ['x', 'li'])
  assert.equal(inserted.package_snapshot.version, catalog.version)
  assert.equal(inserted.package_snapshot.package.id, 'v2_reach')

  // A design is an order-level option even for campaigns with multiple posts.
  for (const type of ['single', 'campaign']) {
    for (const pkg of campaignPackages(catalog)) {
      const order = {
        request_type: type, category: 'books', selected_package: pkg.id,
        channels: pkg.channels ?? ['x', 'li'].slice(0, pkg.channelCount),
      }
      assert.equal((await submit(order)).status, 200)
      const original = inserted.final_total
      const extra = pkg.id === 'v2_elite' ? 0 : 500
      const response = await submit({ ...order, selected_extras: ['video_design', 'video_design'], video_price: 1 })
      assert.equal(response.status, 200)
      assert.equal((await response.json()).quotedTotal, original + extra)
      assert.equal(inserted.final_total, original + extra)
      assert.equal(inserted.total_amount, original + extra)
      assert.equal(inserted.base_price, original)
      assert.equal(inserted.extras_total, extra)
      assert.equal(inserted.user_selected_extras.includes('video_design'), extra > 0)
      assert.equal(inserted.package_snapshot.pricing.total, Math.round((original + extra) * 100))
      assert.deepEqual(inserted.package_snapshot.pricing.extras, extra
        ? [{ id: 'video_design', name: 'تصميم فيديو', price: 50000 }] : [])
    }
  }
})
