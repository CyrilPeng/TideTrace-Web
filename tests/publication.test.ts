import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { checkContent, loadSite, sha256, verifyReleases, type Publication, type Release } from '../src/lib/publication.ts'
import { parseEdition, readWithdrawalState, type Edition } from '../src/lib/protocol.ts'

const path = 'contracts/v1/fixtures/edition.json'
const bytes = readFileSync(path)
const api = 'https://api.tidetrace.example'
const config: Publication = {
  site: 'https://preview.invalid', approved: true, editionSha256: sha256(bytes), hosts: ['store.invalid'],
  releases: [], feedback: false, previous: { sequence: 41, entries: [] },
  updates: { revision: 1, generatedAt: '2026-01-02T00:00:00Z' },
}
const release: Release = {
  platform: 'android', arch: 'arm64', version: '1.0.0', channel: 'direct', released: '2026-01-01',
  requirements: '测试系统', notes: '仅在单元测试中模拟', notesUrl: 'https://preview.invalid/download/',
  install: '安装核对', upgrade: '同渠道升级',
  state: 'public', approved: true, signature: '测试记录', commit: 'a'.repeat(40), license: 'GPL-3.0-only',
  supportsDealLinks: true,
  source: { url: 'https://static.preview.invalid/1.0.0/sample-source', file: path, sha256: sha256(bytes), size: statSync(path).size },
  package: {
    url: 'https://static.preview.invalid/1.0.0/sample-package', file: 'contracts/v1/fixtures/cases.json',
    sha256: sha256(readFileSync('contracts/v1/fixtures/cases.json')),
    size: statSync('contracts/v1/fixtures/cases.json').size,
  },
}

test('默认仅演示，生产缺少输入、演示开关残留或未知模式均中止', () => {
  assert.equal(loadSite({}).demo, true)
  assert.equal(loadSite({ TIDETRACE_EDITION: path }).editionSha256, sha256(bytes))
  assert.throws(() => loadSite({ TIDETRACE_MODE: 'production' }))
  assert.throws(() => loadSite({ TIDETRACE_MODE: 'production', TIDETRACE_EDITION: path, TIDETRACE_PUBLICATION: path, TIDETRACE_DEMO_APP: 'windows' }))
  assert.throws(() => loadSite({ TIDETRACE_MODE: 'unknown' }))
  assert.throws(() => loadSite({ TIDETRACE_DEMO_FEEDBACK: 'https://offsite.example/feedback' }))
  assert.throws(() => loadSite({ TIDETRACE_DEMO_APP: 'fake-platform' }))
})

test('显式标记与移除标记的样刊均被生产校验拒绝', () => {
  const sample = parseEdition(JSON.parse(bytes.toString()), api)
  assert.throws(() => checkContent(sample, config), /合成样刊/)
  delete sample.home.demo
  sample.manifest.generated_at = '2020-01-01T00:00:00Z'
  assert.throws(() => checkContent(sample, config), /示例地址/)
  assert.throws(() => checkContent(sample, { ...config, previous: { sequence: 42, entries: [] } }), /同一发布批次/)
})

test('首页和详情整段缺失，仍能提取撤回并合并到上期', () => {
  const { manifest, withdrawals } = JSON.parse(bytes.toString()) as Edition
  withdrawals.entries.push({ id: 'starport', reason: '演练', revision: 4 })
  const recovery = readWithdrawalState({ manifest, withdrawals }, api)
  const replay = parseEdition(JSON.parse(bytes.toString()), api, recovery)
  assert.ok(!replay.home.items.some(card => card.id === 'starport'))
  assert.equal(replay.details.starport, undefined)
})

test('核对本地替身文件摘要、渠道与源码，拒绝混包、错误域名和实验版', () => {
  const verify = (...releases: Release[]) => verifyReleases({ ...config, releases }, '.')
  verify(release)
  const store: Release = { ...release, platform: 'ios', channel: 'store', store: 'https://store.invalid/app', package: undefined }
  verify(store)
  assert.throws(() => verify({ ...store, store: 'https://other.invalid/app' }))
  assert.throws(() => verify({ ...store, store: 'https://store.invalid/app?channel=stable' }))
  assert.throws(() => verify({ ...store, store: 'https://store.invalid/app#ios' }))
  assert.throws(() => verify(release, release))
  assert.throws(() => verify({ ...release, platform: 'harmony' }))
  assert.throws(() => verify({ ...release, package: undefined }))
  assert.throws(() => verify({ ...release, package: release.source }))
  assert.throws(() => verify({ ...release, source: { ...release.source, sha256: 'b'.repeat(64) } }))
  assert.throws(() => verify({ ...release, source: { ...release.source, url: 'https://github.com/1.0.0/file' } }))
  assert.throws(() => verify({ ...release, source: { ...release.source, url: 'https://static.preview.invalid/0.9/file' } }))
  assert.throws(() => verify({ ...release, source: { ...release.source, size: release.source.size + 1 } }))
  assert.throws(() => verify({ ...release, notesUrl: 'https://store.invalid/notes' }))
  assert.throws(() => verify({ ...release, notesUrl: 'https://preview.invalid/download/#android' }))
  verify({ ...release, state: 'removed', reason: '已停用' })
})
