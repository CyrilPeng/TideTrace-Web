import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { audit } from '../scripts/audit.ts'
import type { Card } from '../src/lib/protocol.ts'
import { parsePublication, sha256, siteSnapshotKey, type Publication } from '../src/lib/publication.ts'

const site = 'https://press.tidetrace.alt'
const identity = {
  TIDETRACE_ANDROID_PACKAGE: 'alt.tidetrace.offline.android',
  TIDETRACE_ANDROID_SHA256: Array(32).fill('AB').join(':'),
  TIDETRACE_IOS_TEAM_ID: 'OFFLINE123',
  TIDETRACE_IOS_BUNDLE_ID: 'alt.tidetrace.offline.ios',
}
const generatedAt = '2025-06-01T00:00:00Z'
const common = {
  revision: 1, channel: 'field', publisher: '离线编辑部', ai_assisted: false,
  published_at: generatedAt, updated_at: generatedAt,
}
const claim = 'https://charts.tidetrace.alt/access'
const claimLink = 'https://CHARTS.tidetrace.alt:443/access'
const claimReference = claim + '#apply'
const termsImage = 'https://static.press.tidetrace.alt/terms.png'
const terms = {
  price_minor: 0, currency: 'CNY', region: '离线港', platform: 'Web', conditions: '每月一次',
  payment_required: false, auto_renew: false, verified_at: generatedAt, valid_until: '2099-01-01T00:00:00Z',
  ends_at: null, claim_url: claim,
}
const items = [
  {
    ...common, id: 'log', kind: 'original', title: '观测日志', url: site + '/article/log',
    byline: '记录员甲', author_id: 'recorder',
  },
  { ...common, id: 'tide', kind: 'event', title: '潮位变化', url: site + '/event/tide' },
  {
    ...common, id: 'charts', kind: 'deal', title: '潮位图表', url: site + '/deals/charts',
    deal: { ...terms, status: 'verified' },
  },
  {
    ...common, id: 'expired', kind: 'deal', title: '已结束图表', url: site + '/deals/expired',
    deal: { ...terms, status: 'expired' },
  },
  {
    ...common, id: 'paused', kind: 'deal', title: '暂停图表', url: site + '/deals/paused',
    deal: { ...terms, status: 'paused', claim_url: null },
  },
] satisfies Card[]
const edition = Buffer.from(JSON.stringify({
  manifest: {
    major: 1, sequence: 1, generated_at: generatedAt,
    home: '/v1/releases/1/home.json', withdrawals: '/v1/releases/1/withdrawals.json',
  },
  home: {
    sequence: 1, edition_id: 'harbour', channels: [{ id: 'field', title: '观测' }],
    items, placements: [], previous: null,
  },
  details: Object.fromEntries(items.map(item => [item.id, {
    id: item.id, revision: item.revision,
    references: [{ publisher: '离线港', title: '图表出处', url: claimReference, published_at: generatedAt }],
    blocks: [
      { type: 'paragraph', text: item.title },
      { type: 'link', text: '图表入口', url: claimLink },
      { type: 'image', text: '图表说明', url: termsImage },
    ],
    timeline: item.kind === 'event' ? [{
      id: 'start', title: '开始观测', text: '记录潮位', at: generatedAt, revision: 1, references: [],
    }] : undefined,
  }])),
  withdrawals: { sequence: 1, entries: [{ id: 'closed', revision: 2, reason: '观测站已关闭' }] },
}))

const environment = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^TIDETRACE_/i.test(key))),
  ASTRO_TELEMETRY_DISABLED: '1', npm_config_offline: 'true', npm_config_update_notifier: 'false',
}

function buildAndCheck(settings: NodeJS.ProcessEnv) {
  const env = { ...environment, ...settings }
  console.log('离线构建与静态验收 · ' + settings.TIDETRACE_MODE)
  execSync('npm run build', { env, stdio: 'inherit' })
  execSync('npm run test:site', { env, stdio: 'inherit' })
}

const directory = mkdtempSync(join(tmpdir(), 'tidetrace-production-'))
const editionPath = join(directory, 'edition.json')
const publicationPath = join(directory, 'publication.json')
const developersDirectory = join(directory, 'developers')
const probe = join(developersDirectory, 'index.html')

function artifact(file: string, text: string) {
  const bytes = Buffer.from(text)
  writeFileSync(join(directory, file), bytes)
  return { file, size: bytes.length, sha256: sha256(bytes), url: 'https://static.press.tidetrace.alt/1.0.0/' + file }
}

try {
  mkdirSync(developersDirectory)
  writeFileSync(probe, '<html data-demo="no"><strong>合成样刊与 JSON Schema</strong></html>')
  await assert.rejects(audit(directory), /生产产物包含合成材料或示例入口/)

  const publication: Publication = {
    approved: true, site, editionSha256: sha256(edition), hosts: ['charts.tidetrace.alt'], feedback: true,
    updates: { revision: 7, generatedAt }, previous: { sequence: 0, entries: [] },
    releases: [{
      platform: 'android', arch: 'arm64', channel: 'direct', version: '1.0.0', released: '2025-06-01',
      requirements: 'Android 12', notes: '离线联调', notesUrl: site + '/download/', install: '安装说明', upgrade: '升级说明',
      state: 'public', approved: true, signature: '虚构签名记录', commit: 'a'.repeat(40), license: 'GPL-3.0-only',
      supportsDealLinks: true, package: artifact('payload.txt', 'offline payload'), source: artifact('source.txt', 'offline source'),
    }],
  }
  writeFileSync(editionPath, edition)
  writeFileSync(publicationPath, JSON.stringify(publication))
  try {
    buildAndCheck({
      ...identity, TIDETRACE_MODE: 'production', TIDETRACE_EDITION: editionPath, TIDETRACE_PUBLICATION: publicationPath,
    })
    for (const path of ['article/log', 'deals/charts', 'deals/expired', 'deals/paused']) {
      const html = readFileSync(join('dist', path, 'index.html'), 'utf8')
      for (const text of ['图表入口', '图表出处', '图表说明']) assert.ok(html.includes(text), path)
      assert.equal(html.includes('href="' + claimLink + '"'), path === 'article/log', path)
      assert.equal(html.includes('href="' + claimReference + '"'), path === 'article/log', path)
      assert.equal(html.includes('src="' + termsImage + '"'), path !== 'deals/paused', path)
    }
    const state = JSON.parse(readFileSync('dist/site-state.json', 'utf8'))
    const withdrawals = { sequence: state.sequence, entries: state.entries }
    const snapshot = siteSnapshotKey(sha256(edition), withdrawals, parsePublication(publication))
    assert.equal(state.snapshotKey, snapshot)
    assert.notEqual(state.snapshotKey, siteSnapshotKey(sha256(edition), withdrawals))
    for (const path of ['', 'deals/charts', 'download', 'download/charts']) {
      const html = readFileSync(join('dist', path, 'index.html'), 'utf8')
      assert.ok(html.includes('data-snapshot="' + snapshot + '"'), path)
      if (!path.startsWith('download')) continue
      assert.ok(html.includes('href="https://static.press.tidetrace.alt/1.0.0/payload.txt"'), path)
      assert.ok(html.includes('href="https://static.press.tidetrace.alt/1.0.0/source.txt"'), path)
    }
    const developers = readFileSync('dist/developers/index.html', 'utf8')
    assert.ok(developers.includes('href="https://api.press.tidetrace.alt/v1/manifest.json"'))
    assert.ok(developers.includes('/tree/main/contracts/v1') && developers.includes('JSON Schema'))
    const android = JSON.parse(readFileSync('dist/.well-known/assetlinks.json', 'utf8'))
    const apple = JSON.parse(readFileSync('dist/apple-app-site-association', 'utf8'))
    assert.equal(android[0].target.package_name, identity.TIDETRACE_ANDROID_PACKAGE)
    assert.deepEqual(android[0].target.sha256_cert_fingerprints, [identity.TIDETRACE_ANDROID_SHA256])
    assert.deepEqual(apple.applinks.details[0].appIDs, [identity.TIDETRACE_IOS_TEAM_ID + '.' + identity.TIDETRACE_IOS_BUNDLE_ID])
  } finally {
    buildAndCheck({ TIDETRACE_MODE: 'demo' })
  }
} finally {
  rmSync(probe, { force: true })
  rmdirSync(developersDirectory)
  rmSync(editionPath, { force: true })
  rmSync(publicationPath, { force: true })
  rmSync(join(directory, 'payload.txt'), { force: true })
  rmSync(join(directory, 'source.txt'), { force: true })
  rmdirSync(directory)
}
