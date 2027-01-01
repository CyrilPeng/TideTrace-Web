import assert from 'node:assert/strict'
import { audit } from '../scripts/audit.ts'
import { preview } from '../scripts/server.ts'
import { publicPages, demo, site, withdrawals, items, manifest, home, edition, deals, releases, releaseCatalog, deepLinks } from '../src/lib/site.ts'
import { route } from '../src/lib/protocol.ts'
import { catalogDigest } from '../src/lib/catalog-data.ts'
import { sha256 } from '../src/lib/publication.ts'
import { parseReleaseCatalog } from '../src/lib/releases.ts'
import { androidAssetLinks, appleAppSiteAssociation } from '../src/lib/deep-links.ts'

const server = await preview()
async function read(path: string, expected = 200) {
  const response = await fetch(server.origin + path, { redirect: 'error' })
  assert.equal(response.status, expected, path)
  return response.text()
}

try {
  const pages = new Map<string, string>()
  const destinations = new Set<string>()
  const paths = [...publicPages, ...deals.map(item => '/download/' + item.id)]
  for (const path of paths) {
    const page = await read(path)
    const canonical = path.startsWith('/download/') ? '/download/' : path
    assert.ok(page.includes('rel="canonical" href="' + site + canonical + '"'), path)
    assert.ok(page.includes('property="og:url" content="' + site + canonical + '"'), path)
    assert.equal(page.includes('合成演示'), demo, path)
    assert.equal(page.includes('astro-island uid='), path === '/deals/', path)
    assert.ok(!page.includes('tidetrace://deals/'), path)
    assert.ok(!page.includes('type="password"'), path)
    pages.set(path, page)
    for (const link of page.matchAll(/(?:href|src|component-url|renderer-url)="(\/[^"#?]*)/g)) {
      destinations.add(link[1]!)
    }
  }
  for (const destination of destinations) await read(destination)
  const sitemap = await read('/sitemap.xml')
  const rss = await read('/rss.xml')
  for (const path of publicPages) assert.ok(sitemap.includes('<loc>' + site + path + '</loc>'), path)
  const catalog = await read('/deals/index.json')
  assert.equal(sha256(Buffer.from(catalog)), catalogDigest)
  assert.ok(!catalog.includes('claim_url'))
  const updates = await read('/v1/releases.json')
  assert.deepEqual(parseReleaseCatalog(JSON.parse(updates)), releaseCatalog)
  assert.equal(releaseCatalog.releases.length, demo ? 0 : releases.filter(entry => entry.state === 'public').length)
  for (const forbidden of ['"file"', '"signature"', '"approved"', '"requirements"', '"run"', 'file://']) {
    assert.ok(!updates.includes(forbidden), forbidden)
  }
  for (const entry of releaseCatalog.releases) {
    assert.ok(!('state' in entry))
    const url = new URL(entry.url)
    const notes = new URL(entry.notesUrl)
    assert.ok(!url.search && !url.hash && !notes.search && !notes.hash)
    if (entry.channel === 'store') assert.ok(!('sha256' in entry) && !('size' in entry))
  }
  assert.deepEqual(JSON.parse(await read('/.well-known/assetlinks.json')), androidAssetLinks(deepLinks))
  assert.deepEqual(JSON.parse(await read('/apple-app-site-association')), appleAppSiteAssociation(deepLinks))
  const rows = JSON.parse(catalog).records
  assert.equal(rows.length, deals.length)
  for (const item of items) {
    const detail = pages.get(route(item))!
    assert.ok(detail.includes('data-id="' + item.id + '" data-revision="' + item.revision + '"'))
    if (item.kind === 'deal') {
      assert.ok(rows.some((row: { id: string, revision: number }) => row.id === item.id && row.revision === item.revision))
      assert.ok(!detail.includes('href="' + item.deal?.claim_url + '"'))
      assert.ok(detail.includes('href="/download/' + item.id + '"'))
    } else assert.ok(rss.includes('<link>' + site + route(item) + '</link>'))
    if (demo) {
      const payload = JSON.parse(await read('/v1/items/' + item.id + '/' + item.revision + '.json'))
      assert.deepEqual(payload, edition.details[item.id])
    }
  }
  for (const entry of withdrawals.entries) {
    for (const section of ['article', 'event', 'deals']) {
      const path = '/' + section + '/' + entry.id
      const closed = await read(path, 410)
      assert.ok(closed.includes('内容已撤回') && !closed.includes('property="og:') && !closed.includes('data-share'))
      assert.ok(!sitemap.includes(path + '</loc>') && !rss.includes(path + '</link>'))
    }
    await read('/v1/items/' + entry.id + '/1.json', 410)
    assert.ok(!rows.some((row: { id: string }) => row.id === entry.id))
  }
  if (demo) {
    assert.deepEqual(JSON.parse(await read('/v1/manifest.json')), manifest)
    assert.deepEqual(JSON.parse(await read(manifest.home)), home)
    assert.deepEqual(JSON.parse(await read(manifest.withdrawals)), withdrawals)
  } else {
    await read('/v1/manifest.json', 404)
    await audit('dist')
  }
  await read('/deals/does-not-exist-test', 404)
  console.log('静态验收通过 · ' + pages.size + ' 个公开与返回页面，' + destinations.size + ' 个站内目标，' + items.length + ' 条修订，' + withdrawals.entries.length + ' 条撤回。')
} finally {
  server.close()
}
