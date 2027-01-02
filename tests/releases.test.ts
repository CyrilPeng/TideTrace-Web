import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createReleaseCatalog, emptyReleaseCatalog, parseReleaseCatalog, type ReleaseCatalog } from '../src/lib/releases.ts'
import type { Publication, Release } from '../src/lib/publication.ts'
import { sha256 } from '../src/lib/publication.ts'

const fixture = JSON.parse(readFileSync('contracts/v1/fixtures/releases.json', 'utf8')) as ReleaseCatalog
const source = { url: 'https://static.preview.invalid/1.0.0/source.tar.gz', file: 'source.tar.gz', sha256: 'c'.repeat(64), size: 200 }
const direct: Release = {
  platform: 'windows', arch: 'x64', version: '1.0.0', channel: 'direct', released: '2027-01-01',
  requirements: 'Windows 11', notes: '首个版本', notesUrl: 'https://preview.invalid/download/',
  install: '解压运行', upgrade: '整包替换', state: 'public', approved: true, signature: '已核验签名',
  commit: 'a'.repeat(40), license: 'GPL-3.0-only', supportsDealLinks: true, source,
  package: { url: 'https://static.preview.invalid/1.0.0/windows.zip', file: 'windows.zip', sha256: 'b'.repeat(64), size: 100 },
}
const config: Publication = {
  approved: true, site: 'https://preview.invalid', editionSha256: sha256(Buffer.from('edition')), hosts: ['store.invalid'],
  feedback: false, updates: { revision: 9, generatedAt: '2027-01-02T00:00:00Z' }, releases: [direct],
  previous: { sequence: 0, entries: [] },
}

test('发布 Schema 样例只含公开白名单字段，商店省略摘要与大小', () => {
  const parsed = parseReleaseCatalog(fixture)
  assert.deepEqual(Object.keys(parsed), ['schemaVersion', 'revision', 'generatedAt', 'releases'])
  assert.deepEqual(Object.keys(parsed.releases[0]!), ['platform', 'arch', 'version', 'channel', 'releasedAt', 'commit', 'url', 'sha256', 'size', 'notesUrl', 'supportsDealLinks'])
  assert.deepEqual(Object.keys(parsed.releases[1]!), ['platform', 'arch', 'version', 'channel', 'releasedAt', 'commit', 'url', 'notesUrl', 'supportsDealLinks'])
  assert.ok(!('sha256' in parsed.releases[1]!))
  assert.ok(!('size' in parsed.releases[1]!))
})

test('公开投影排除测试和撤回记录，不泄漏审核、源码、本地文件与 CI 地址', () => {
  const store: Release = { ...direct, platform: 'ios', arch: 'arm64', channel: 'store', package: undefined, store: 'https://store.invalid/app' }
  const testing: Release = { ...direct, platform: 'linux', state: 'test', reason: '尚未验收' }
  const removed: Release = { ...direct, platform: 'macos', state: 'removed', reason: '已撤回' }
  const catalog = createReleaseCatalog({ ...config, releases: [direct, store, testing, removed] })
  assert.equal(catalog.revision, 9)
  assert.equal(catalog.releases.length, 2)
  assert.equal(catalog.releases.find(entry => entry.channel === 'direct')!.size, 100)
  assert.ok(!('sha256' in catalog.releases.find(entry => entry.channel === 'store')!))
  assert.ok(!('size' in catalog.releases.find(entry => entry.channel === 'store')!))
  const body = JSON.stringify(catalog)
  for (const forbidden of ['source.tar.gz', '"file"', '"state"', 'requirements', 'signature', 'approved', 'reason', '"run"']) {
    assert.ok(!body.includes(forbidden), forbidden)
  }
  assert.deepEqual(emptyReleaseCatalog(2, '2027-01-01T00:00:00+08:00'), {
    schemaVersion: 1, revision: 2, generatedAt: '2026-12-31T16:00:00.000Z', releases: [],
  })
})

test('损坏、越权字段、非公开状态、非版本化包与私有地址均被拒绝', () => {
  const mutate = (change: (value: ReleaseCatalog) => void) => {
    const value = structuredClone(fixture)
    change(value)
    return value
  }
  assert.throws(() => parseReleaseCatalog(null))
  assert.throws(() => parseReleaseCatalog('{broken'))
  assert.throws(() => parseReleaseCatalog(mutate(value => { Object.assign(value, { schemaVersion: 2 }) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.revision = 0 })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.generatedAt = '2027-01-02T03:04:05+00:00' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { Object.assign(value, { audit: '内部审核' }) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.platform = 'harmony' as 'windows' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.arch = 'x'.repeat(17) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.version = 'latest' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { Object.assign(value.releases[0]!, { state: 'public' }) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { Object.assign(value.releases[0]!, { sha256: null }) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.size = 0 })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[1]!.size = 10 })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { Object.assign(value.releases[1]!, { sha256: null }) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { Object.assign(value.releases[1]!, { size: null }) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.url = 'https://static.tidetrace.example/latest/app.zip' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.url = 'https://static.tidetrace.example/1.0.0/app.zip?token=secret' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.url = 'https://static.tidetrace.example/1.0.0/app.zip#download' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[1]!.url = 'https://apps.tidetrace.example/ios?campaign=launch' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.notesUrl = 'https://tidetrace.example/download/?channel=stable' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.notesUrl = 'https://tidetrace.example/download/#windows' })))
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.url = 'file:///tmp/app.zip' })))
  for (const url of ['http://static.tidetrace.example/1.0.0/app.zip', 'https://localhost/1.0.0/app.zip',
    'https://127.0.0.1/1.0.0/app.zip', 'https://192.168.1.2/1.0.0/app.zip', 'https://update.internal/1.0.0/app.zip']) {
    assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases[0]!.url = url })), url)
  }
  assert.throws(() => parseReleaseCatalog(mutate(value => { value.releases.push(value.releases[0]!) })))
  assert.throws(() => parseReleaseCatalog(mutate(value => {
    value.releases = Array.from({ length: 101 }, (_, index) => {
      const version = '1.0.' + (index + 1)
      return { ...value.releases[0]!, version, url: 'https://static.tidetrace.example/' + version + '/app.zip' }
    })
  })))
})

test('目录拒绝空查询、空片段和晚于生成时间的记录', () => {
  for (const field of ['url', 'notesUrl'] as const) {
    for (const suffix of ['?', '#']) {
      const input = structuredClone(fixture)
      input.releases[0]![field] += suffix
      assert.throws(() => parseReleaseCatalog(input), field + suffix)
    }
  }
  const input = structuredClone(fixture)
  input.releases[0]!.releasedAt = new Date(Date.parse(input.generatedAt) + 1).toISOString()
  assert.throws(() => parseReleaseCatalog(input), /生成时间早于版本发布日期/)
})

test('目录修订与时间回退、同修订不同内容均被拒绝', () => {
  assert.deepEqual(parseReleaseCatalog(fixture, fixture), fixture)
  assert.throws(() => parseReleaseCatalog({ ...fixture, revision: 6 }, fixture), /修订不得回退/)
  assert.throws(() => parseReleaseCatalog({ ...fixture, generatedAt: '2027-01-01T00:00:00Z' }, fixture), /时间不得回退/)
  assert.throws(() => parseReleaseCatalog({ ...fixture, releases: [] }, fixture), /同一更新目录修订/)
  assert.equal(parseReleaseCatalog({ ...fixture, revision: 8, generatedAt: '2027-01-03T00:00:00Z' }, fixture).revision, 8)
})
