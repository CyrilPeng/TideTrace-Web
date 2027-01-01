import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateNativePublication } from '../scripts/native-publication.ts'
import { parsePublication, sha256, verifyReleases, type Publication } from '../src/lib/publication.ts'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'tidetrace-native-'))
  const artifact = join(root, 'artifact')
  mkdirSync(artifact)
  const payload = join(artifact, 'tidetrace.zip')
  const source = join(artifact, 'source.tar.gz')
  writeFileSync(payload, 'native package')
  writeFileSync(source, 'corresponding source')
  const manifestPath = join(artifact, 'manifest.json')
  const manifest = {
    platform: 'windows', version: '1.0.0', commit: 'a'.repeat(40),
    run: 'https://github.com/CyrilPeng/TideTrace/actions/runs/123/attempts/1',
    file: 'tidetrace.zip', sha256: sha256(readFileSync(payload)), arch: 'x64', signing: 'release', device_verified: true,
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  writeFileSync(join(artifact, 'SHA256SUMS'), manifest.sha256 + '  tidetrace.zip\n' + sha256(readFileSync(manifestPath)) + '  manifest.json\n')
  const review = {
    manifestSha256: sha256(readFileSync(manifestPath)), run: manifest.run, approved: true, deviceVerified: true,
    releasedAt: '2026-01-01T00:00:00Z', requirements: 'Windows 11', notes: '首个审核版本',
    notesUrl: 'https://preview.invalid/download/', install: '解压运行', upgrade: '整包替换',
    signing: 'release', signature: '发布签名已验收', packageUrl: 'https://static.preview.invalid/1.0.0/tidetrace.zip',
    source: { file: 'source.tar.gz', url: 'https://static.preview.invalid/1.0.0/source.tar.gz', sha256: sha256(readFileSync(source)) },
    supportsDealLinks: true,
  }
  const reviewPath = join(artifact, 'release.review.json')
  writeFileSync(reviewPath, JSON.stringify(review, null, 2))
  const base: Publication = {
    approved: true, site: 'https://preview.invalid', editionSha256: 'd'.repeat(64), hosts: ['store.invalid'],
    feedback: false, updates: { revision: 1, generatedAt: '2025-12-31T00:00:00Z' }, releases: [],
    previous: { sequence: 0, entries: [] },
  }
  const basePath = join(root, 'base.json')
  writeFileSync(basePath, JSON.stringify(base))
  return { root, artifact, payload, source, manifest, manifestPath, review, reviewPath, basePath }
}

function options(input: ReturnType<typeof fixture>, name = 'generated/publication.json') {
  return {
    base: input.basePath, reviews: [input.reviewPath], output: join(input.root, name), revision: 2,
    generatedAt: '2026-01-02T00:00:00Z',
  }
}

test('已审核 Native manifest 生成完整发布输入并复核本地包、源码和版本化地址', () => {
  const input = fixture()
  const result = generateNativePublication(options(input))
  assert.equal(result.releases.length, 1)
  assert.equal(result.releases[0]!.state, 'public')
  assert.equal(result.updates.revision, 2)
  assert.ok(result.releases[0]!.package!.size > 0)
  const saved = parsePublication(JSON.parse(readFileSync(join(input.root, 'generated/publication.json'), 'utf8')))
  verifyReleases(saved, join(input.root, 'generated'))
  const savedRelease = saved.releases[0]!
  assert.equal(savedRelease.state, 'public')
  assert.ok(savedRelease.state === 'public' && !savedRelease.package!.file.startsWith(input.root))
  const body = JSON.stringify(saved)
  assert.ok(!body.includes('actions/runs'))
  assert.ok(!body.includes('deviceVerified'))
  assert.ok(!body.includes('manifestSha256'))
})

test('原型签名、设备未验收、审核绑定和摘要异常均不能成为公开版本', () => {
  for (const signing of ['debug', 'unsigned', 'ad-hoc', 'not-requested']) {
    const input = fixture()
    input.manifest.signing = signing
    input.review.signing = signing
    writeFileSync(input.manifestPath, JSON.stringify(input.manifest))
    writeFileSync(join(input.artifact, 'SHA256SUMS'), input.manifest.sha256 + '  tidetrace.zip\n' + sha256(readFileSync(input.manifestPath)) + '  manifest.json\n')
    input.review.manifestSha256 = sha256(readFileSync(input.manifestPath))
    writeFileSync(input.reviewPath, JSON.stringify(input.review))
    assert.throws(() => generateNativePublication(options(input)), /不能公开发布/)
  }
  const device = fixture()
  device.manifest.device_verified = false
  writeFileSync(device.manifestPath, JSON.stringify(device.manifest))
  writeFileSync(join(device.artifact, 'SHA256SUMS'), device.manifest.sha256 + '  tidetrace.zip\n' + sha256(readFileSync(device.manifestPath)) + '  manifest.json\n')
  device.review.manifestSha256 = sha256(readFileSync(device.manifestPath))
  writeFileSync(device.reviewPath, JSON.stringify(device.review))
  assert.throws(() => generateNativePublication(options(device)), /设备验收/)

  const binding = fixture()
  binding.review.run = 'https://github.com/CyrilPeng/TideTrace/actions/runs/999/attempts/1'
  writeFileSync(binding.reviewPath, JSON.stringify(binding.review))
  assert.throws(() => generateNativePublication(options(binding)), /审核记录未绑定/)

  const fragment = fixture()
  fragment.review.notesUrl += '#windows'
  writeFileSync(fragment.reviewPath, JSON.stringify(fragment.review))
  assert.throws(() => generateNativePublication(options(fragment)))

  const tampered = fixture()
  writeFileSync(tampered.payload, 'tampered')
  assert.throws(() => generateNativePublication(options(tampered)), /摘要不匹配/)
})

test('拒绝混合提交、路径越界、修订回退和重复覆盖', () => {
  const first = fixture()
  const second = fixture()
  second.manifest.commit = 'b'.repeat(40)
  writeFileSync(second.manifestPath, JSON.stringify(second.manifest))
  writeFileSync(join(second.artifact, 'SHA256SUMS'), second.manifest.sha256 + '  tidetrace.zip\n' + sha256(readFileSync(second.manifestPath)) + '  manifest.json\n')
  second.review.manifestSha256 = sha256(readFileSync(second.manifestPath))
  writeFileSync(second.reviewPath, JSON.stringify(second.review))
  assert.throws(() => generateNativePublication({ ...options(first), reviews: [first.reviewPath, second.reviewPath] }), /同一提交与版本/)

  const traversal = fixture()
  traversal.review.source.file = '../outside.tar.gz'
  writeFileSync(traversal.reviewPath, JSON.stringify(traversal.review))
  assert.throws(() => generateNativePublication(options(traversal)), /路径越界|ENOENT/)

  const rollback = fixture()
  assert.throws(() => generateNativePublication({ ...options(rollback), revision: 1 }), /递增/)

  const duplicate = fixture()
  generateNativePublication(options(duplicate))
  assert.throws(() => generateNativePublication({
    ...options(duplicate, 'second/publication.json'), base: join(duplicate.root, 'generated/publication.json'), revision: 3,
  }), /禁止静默覆盖/)
})
