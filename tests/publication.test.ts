import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkContent, loadSite, sha256, siteSnapshotKey, verifyReleases, type Publication, type Release } from '../src/lib/publication.ts'
import { parseEdition, readWithdrawalState, type Edition } from '../src/lib/protocol.ts'

const path = 'contracts/v1/fixtures/edition.json'
const bytes = readFileSync(path)
const api = 'https://api.tidetrace.example'
const config: Publication = {
  site: 'https://preview.invalid', approved: true, editionSha256: sha256(bytes), hosts: ['store.invalid'],
  releases: [], feedback: false, previous: { sequence: 41, entries: [] },
  updates: { revision: 1, generatedAt: '2026-01-02T00:00:00Z' },
}
const release = {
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
} satisfies Release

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

const press = { ...config, site: 'https://press.tidetrace.alt', hosts: [], previous: { sequence: 0, entries: [] } }

function issue(sequence: number, ids: string[]) {
  const generated = '2025-06-0' + sequence + 'T00:00:00Z'
  const directory = '/v1/releases/' + sequence + '/'
  const items = ids.map(id => ({
    id, kind: 'original', revision: 1, channel: 'field', publisher: '观测站', title: id,
    author_id: 'recorder', byline: '记录员', published_at: '2025-06-01T00:00:00Z',
    updated_at: '2025-06-01T00:00:00Z', ai_assisted: false, url: press.site + '/article/' + id,
  }))
  return {
    manifest: { major: 1, sequence, generated_at: generated, home: directory + 'home.json', withdrawals: directory + 'withdrawals.json' },
    home: {
      sequence, edition_id: 'issue-' + sequence, channels: [{ id: 'field', title: '观测' }], items, placements: [],
      previous: sequence === 1 ? null : '/v1/releases/' + (sequence - 1) + '/home.json',
    },
    details: Object.fromEntries(ids.map(id => [id, { id, revision: 1, references: [], blocks: [{ type: 'paragraph', text: id }] }])),
    withdrawals: { sequence, entries: [] as Edition['withdrawals']['entries'] },
  }
}

test('累计发布两期，往期卡片和详情继续可读，新类型有配对详情时仍跳过', () => {
  const first = parseEdition(issue(1, ['harbor']), api)
  checkContent(first, press)
  const input = issue(2, ['harbor', 'log', 'future'])
  input.home.items[2]!.kind = 'future-document'
  const next = parseEdition(input, api, first.withdrawals)
  checkContent(next, { ...press, previous: first.withdrawals })
  assert.deepEqual(next.home.items.map(item => item.id), ['harbor', 'log'])
  assert.deepEqual(next.details.harbor, first.details.harbor)
  assert.equal(next.skipped, 1)
})

test('生产校验拒绝缺少卡片的孤立详情，保留上期完整内容', () => {
  const first = parseEdition(issue(1, ['harbor']), api)
  for (const id of ['harbor', '__proto__']) {
    const input = issue(2, [id, 'log'])
    input.home.items.shift()
    const candidate = parseEdition(input, api, first.withdrawals)
    assert.equal(candidate.details[id], undefined)
    assert.throws(() => checkContent(candidate, { ...press, previous: first.withdrawals }), /详情缺少对应卡片/)
  }
  assert.equal(first.home.items[0]!.id, 'harbor')
  assert.equal(first.details.harbor!.blocks[0]!.text, 'harbor')
})

test('当期及已知撤回优先，残留详情和旧卡片不会复活', () => {
  const previous = { sequence: 1, entries: [{ id: 'harbor', revision: 2, reason: '上期撤回' }] }
  const input = issue(2, ['harbor', 'log', 'kept'])
  input.home.items = input.home.items.filter(item => item.id === 'kept')
  input.withdrawals.entries.push({ id: 'log', revision: 2, reason: '本期撤回' })
  const next = parseEdition(input, api, previous)
  checkContent(next, { ...press, previous })
  assert.deepEqual(Object.keys(next.details), ['kept'])
  assert.deepEqual(next.withdrawals.entries.map(entry => entry.id), ['harbor', 'log'])
})

test('内容相同的站点也随分发修订、直装或商店撤下、源码和唤起能力变化失效', () => {
  const key = (releases: Release[], updates = config.updates) =>
    siteSnapshotKey(config.editionSha256, config.previous, { updates, releases })
  const store: Release = { ...release, channel: 'store', store: 'https://store.invalid/app', package: undefined }
  const removed: Release = { ...release, state: 'removed', reason: '已撤下' }
  const current = key([release, store])
  assert.equal(key(structuredClone([release, store])), current)
  const repacked = { ...release, package: { ...release.package, file: 'artifacts/' + release.package.sha256 } }
  assert.equal(key([repacked, store]), current)
  assert.notEqual(key([release, store], { ...config.updates, revision: 2 }), current)
  assert.notEqual(key([removed, store]), current)
  assert.notEqual(key([release, { ...removed, channel: 'store' }]), current)
  assert.notEqual(key([{ ...release, source: { ...release.source, url: release.source.url + '-new' } }, store]), current)
  assert.notEqual(key([{ ...release, supportsDealLinks: false }, store]), current)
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

function localRelease() {
  const parent = mkdtempSync(join(tmpdir(), 'tidetrace-publication-'))
  const root = join(parent, 'release-input')
  const files = join(root, 'files')
  mkdirSync(files, { recursive: true })
  writeFileSync(join(files, 'source.tar.gz'), bytes)
  writeFileSync(join(files, 'package.zip'), readFileSync(release.package.file))
  const entry = {
    ...release,
    source: { ...release.source, file: 'files/source.tar.gz' },
    package: { ...release.package, file: 'files/package.zip' },
  }
  const verify = () => verifyReleases({ ...config, releases: [entry] }, root)
  return { parent, root, files, entry, verify }
}

test('即使大小和摘要一致，包和源码也只能使用审核目录内的相对路径', () => {
  for (const kind of ['package', 'source'] as const) {
    const { parent, root, entry, verify } = localRelease()
    verify()
    const file = entry[kind]
    const inside = join(root, file.file)
    writeFileSync(join(parent, 'release-input.zip'), readFileSync(inside))
    for (const name of ['../release-input.zip', '..\\release-input.zip', inside, 'C:\\release-input.zip']) {
      file.file = name
      assert.throws(verify, /路径越界/)
    }
  }
})

test('包和源码路径拒绝指向目录内外的中间符号链接或联接点', () => {
  const { parent, root, files, entry, verify } = localRelease()
  const outside = join(parent, 'release-input-other')
  mkdirSync(outside)
  writeFileSync(join(outside, 'source.tar.gz'), bytes)
  symlinkSync(outside, join(root, 'external'), 'junction')
  symlinkSync(files, join(root, 'internal'), 'junction')
  entry.source.file = 'external/source.tar.gz'
  assert.throws(verify, /符号链接|路径越界/)
  entry.source.file = 'files/source.tar.gz'
  entry.package.file = 'internal/package.zip'
  assert.throws(verify, /符号链接/)
})

test('拒绝指向审核目录内普通文件的末端符号链接', context => {
  const { root, files, entry, verify } = localRelease()
  try {
    symlinkSync(join(files, 'package.zip'), join(root, 'linked.zip'), 'file')
  } catch (error) {
    if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EPERM') throw error
    return context.skip('当前 Windows 用户无文件符号链接权限')
  }
  entry.package.file = 'linked.zip'
  assert.throws(verify, /符号链接/)
})
