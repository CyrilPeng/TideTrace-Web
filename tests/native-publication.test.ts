import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, win32 } from 'node:path'
import { generateNativePublication } from '../scripts/native-publication.ts'
import { parsePublication, sha256, verifyReleases, type Publication } from '../src/lib/publication.ts'

function fixture(version = '1.0.0') {
  const root = mkdtempSync(join(tmpdir(), 'tidetrace-native-'))
  const artifact = join(root, 'artifact')
  mkdirSync(artifact)
  const payload = join(artifact, 'tidetrace.zip')
  const source = join(artifact, 'source.tar.gz')
  writeFileSync(payload, 'native package ' + version)
  writeFileSync(source, 'corresponding source ' + version)
  const manifestPath = join(artifact, 'manifest.json')
  const manifest = {
    platform: 'windows', version, commit: 'a'.repeat(40),
    run: 'https://github.com/KnowAndShare-Dev/TideTrace/actions/runs/123/attempts/1',
    file: 'tidetrace.zip', sha256: sha256(readFileSync(payload)), arch: 'x64', signing: 'release', device_verified: true,
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  writeFileSync(join(artifact, 'SHA256SUMS'), manifest.sha256 + '  tidetrace.zip\n' + sha256(readFileSync(manifestPath)) + '  manifest.json\n')
  const review = {
    manifestSha256: sha256(readFileSync(manifestPath)), run: manifest.run, approved: true, deviceVerified: true,
    releasedAt: '2026-01-01T00:00:00Z', requirements: 'Windows 11', notes: '首个审核版本',
    notesUrl: 'https://preview.invalid/download/', install: '解压运行', upgrade: '整包替换',
    signing: 'release', signature: '发布签名已验收', packageUrl: 'https://static.preview.invalid/' + version + '/tidetrace.zip',
    source: { file: 'source.tar.gz', url: 'https://static.preview.invalid/' + version + '/source.tar.gz', sha256: sha256(readFileSync(source)) },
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

test('连续发布到不同目录后，新旧同名包和源码均可独立核对大小和摘要', () => {
  const first = fixture()
  const second = fixture('1.0.10')
  const previous = options(first)
  const next = { ...options(second), base: previous.output, revision: 3 }
  const history = generateNativePublication(previous).releases[0]!
  assert.equal(history.state, 'public')
  generateNativePublication(next)
  const directory = dirname(next.output)
  const saved = parsePublication(JSON.parse(readFileSync(next.output, 'utf8')))
  assert.equal(saved.updates.revision, 3)
  assert.deepEqual(saved.releases.map(entry => entry.version), ['1.0.0', '1.0.10'])
  for (const [index, input] of [first, second].entries()) {
    const entry = saved.releases[index]!
    assert.equal(entry.state, 'public')
    for (const [file, original] of [[entry.package!, input.payload], [entry.source, input.source]] as const) {
      const expected = readFileSync(original)
      assert.ok(!win32.isAbsolute(file.file))
      assert.ok(!file.file.includes('\\') && !file.file.split('/').includes('..'))
      assert.equal(file.size, expected.length)
      assert.equal(file.sha256, sha256(expected))
      assert.deepEqual(readFileSync(join(directory, file.file)), expected)
    }
  }
  writeFileSync(join(dirname(previous.output), history.package!.file), 'changed history')
  writeFileSync(join(dirname(previous.output), history.source.file), 'changed source')
  assert.throws(() => generateNativePublication({ ...next, output: join(directory, 'retry.json') }), /大小不匹配/)
  writeFileSync(second.payload, 'changed input')
  writeFileSync(second.source, 'changed input source')
  verifyReleases(saved, directory)
})

test('从历史清单所在目录迁移商店源码，保留商店入口和已移除状态', () => {
  const first = fixture()
  const base = generateNativePublication(options(first))
  const entry = base.releases[0]!
  assert.equal(entry.state, 'public')
  base.releases = [
    {
      ...entry, platform: 'ios', channel: 'store', store: 'https://store.invalid/app', package: undefined,
      source: { ...entry.source, file: 'artifact/source.tar.gz' },
    },
    { ...entry, state: 'removed', reason: '已撤回' },
  ]
  writeFileSync(first.basePath, JSON.stringify(base))
  const next = { ...options(fixture('1.1.0')), base: first.basePath, revision: 3 }
  const result = generateNativePublication(next)
  const store = result.releases[0]!
  assert.equal(store.state, 'public')
  assert.equal(store.store, 'https://store.invalid/app')
  assert.equal(store.package, undefined)
  assert.deepEqual(readFileSync(join(dirname(next.output), store.source.file)), readFileSync(first.source))
  assert.equal(result.releases[1]!.state, 'removed')
})

test('同目录续发和重试复用一致制品，拒绝覆盖已有清单或冲突文件', () => {
  const input = fixture()
  const original = options(input)
  generateNativePublication(original)
  const directory = dirname(original.output)
  const next = { ...options(fixture('1.1.0')), output: join(directory, 'next.json'), base: original.output, revision: 3 }
  const result = generateNativePublication(next)
  verifyReleases(result, directory)
  const retry = { ...next, output: join(directory, 'retry.json') }
  assert.deepEqual(generateNativePublication(retry), result)
  assert.throws(() => generateNativePublication(next), /已存在|EEXIST/)
  const imported = result.releases[1]!
  assert.equal(imported.state, 'public')
  const target = join(directory, imported.package!.file)
  const conflict = Buffer.alloc(imported.package!.size, 1)
  writeFileSync(target, conflict)
  const output = join(directory, 'conflict.json')
  assert.throws(() => generateNativePublication({ ...next, output }), /摘要不匹配|冲突/)
  assert.deepEqual(readFileSync(target), conflict)
  assert.equal(existsSync(output), false)
})

test('拒绝通过输入或输出目录链接读取和写入制品', () => {
  const input = fixture()
  const external = join(input.root, 'external')
  mkdirSync(external)
  const target = options(input)
  mkdirSync(dirname(target.output))
  symlinkSync(external, join(dirname(target.output), 'artifacts'), 'junction')
  assert.throws(() => generateNativePublication(target), /符号链接|路径越界/)
  assert.deepEqual(readdirSync(external), [])
  writeFileSync(join(external, 'source.tar.gz'), readFileSync(input.source))
  symlinkSync(external, join(input.artifact, 'sources'), 'junction')
  input.review.source.file = 'sources/source.tar.gz'
  writeFileSync(input.reviewPath, JSON.stringify(input.review))
  assert.throws(() => generateNativePublication(options(input, 'other/publication.json')), /符号链接|路径越界/)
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
  binding.review.run = 'https://github.com/KnowAndShare-Dev/TideTrace/actions/runs/999/attempts/1'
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
