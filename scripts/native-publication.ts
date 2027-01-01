import { constants, copyFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, win32 } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { fileDigest, parsePublication, verifyReleases, type Publication, type Release } from '../src/lib/publication.ts'
import { publicationDirectory, publicationFile, regularFile } from '../src/lib/publication-path.ts'
import { createReleaseCatalog, isIsoUtc, publicDistributionUrl } from '../src/lib/releases.ts'
import { platformKeys } from '../src/lib/platforms.ts'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const label = z.string().trim().min(1)
const https = z.string().refine(publicDistributionUrl)
const nativeManifest = z.object({
  platform: z.enum(platformKeys),
  version: label,
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  run: https,
  file: label,
  sha256: digest,
  arch: label,
  signing: label,
  device_verified: z.boolean(),
})
const review = z.object({
  manifestSha256: digest,
  run: https,
  approved: z.literal(true),
  deviceVerified: z.literal(true),
  releasedAt: z.string().refine(isIsoUtc),
  requirements: label,
  notes: label,
  notesUrl: https,
  install: label,
  upgrade: label,
  signing: label,
  signature: label,
  packageUrl: https,
  source: z.object({ file: label, url: https, sha256: digest }).strict(),
  supportsDealLinks: z.boolean(),
}).strict()

function readJson(path: string) {
  const file = regularFile(path)
  if (lstatSync(file).size > 1024 * 1024) throw new Error('发布元数据超过 1 MiB 限制')
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as unknown
}

function verifyChecksums(directory: string, manifest: z.infer<typeof nativeManifest>, manifestPath: string) {
  const checksumPath = publicationFile(directory, 'SHA256SUMS')
  const rows = readFileSync(checksumPath, 'utf8').split(/\r?\n/).filter(Boolean)
  const expected = new Map([[manifest.file, manifest.sha256], ['manifest.json', fileDigest(manifestPath)]])
  if (rows.length !== expected.size) throw new Error('Native SHA256SUMS 条目数量错误')
  for (const row of rows) {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(row)
    if (!match || expected.get(match[2]!) !== match[1]) throw new Error('Native SHA256SUMS 与清单不匹配')
    expected.delete(match[2]!)
  }
  if (expected.size) throw new Error('Native SHA256SUMS 缺少条目')
}

function importOne(path: string) {
  const directory = dirname(resolve(path))
  const approval = review.parse(readJson(path))
  const manifestPath = publicationFile(directory, 'manifest.json')
  const manifest = nativeManifest.parse(readJson(manifestPath))
  verifyChecksums(directory, manifest, manifestPath)
  if (approval.manifestSha256 !== fileDigest(manifestPath) || approval.run !== manifest.run) {
    throw new Error('审核记录未绑定当前 manifest 与 CI 运行')
  }
  if (!manifest.device_verified) throw new Error('设备验收未完成的 Native 制品不能公开发布')
  if (/(?:debug|unsigned|ad-?hoc|not-requested)/i.test(manifest.signing)) throw new Error('调试、未签名或临时签名制品不能公开发布')
  if (approval.signing !== manifest.signing) throw new Error('审核签名状态与 Native manifest 不一致')
  if (win32.basename(manifest.file) !== manifest.file) throw new Error('制品路径越界')
  const packagePath = publicationFile(directory, manifest.file)
  if (fileDigest(packagePath) !== manifest.sha256) throw new Error('Native 安装包摘要不匹配')
  const sourcePath = publicationFile(directory, approval.source.file)
  if (fileDigest(sourcePath) !== approval.source.sha256) throw new Error('对应源码摘要不匹配')
  if (Date.parse(approval.releasedAt) > Date.now() + 300000) throw new Error('发布时间尚未到达')
  const size = lstatSync(packagePath).size
  if (!size) throw new Error('Native 安装包为空')
  const entry: Release = {
    platform: manifest.platform,
    arch: manifest.arch,
    version: manifest.version,
    channel: 'direct',
    released: approval.releasedAt.slice(0, 10),
    requirements: approval.requirements,
    notes: approval.notes,
    notesUrl: approval.notesUrl,
    install: approval.install,
    upgrade: approval.upgrade,
    state: 'public',
    approved: true,
    signature: approval.signature,
    commit: manifest.commit,
    license: 'GPL-3.0-only',
    supportsDealLinks: approval.supportsDealLinks,
    source: {
      url: approval.source.url,
      file: approval.source.file,
      sha256: approval.source.sha256,
      size: lstatSync(sourcePath).size,
    },
    package: {
      url: approval.packageUrl,
      file: manifest.file,
      sha256: manifest.sha256,
      size,
    },
  }
  return { entry, manifest, approval, directory }
}

function copyArtifacts(entry: Release, directory: string, artifacts: string) {
  if (entry.state !== 'public') return
  for (const file of [entry.source, entry.package]) {
    if (!file) continue
    const source = publicationFile(directory, file.file)
    const target = join(artifacts, file.sha256)
    if (!lstatSync(target, { throwIfNoEntry: false })) {
      copyFileSync(source, target, constants.COPYFILE_EXCL)
    }
    file.file = 'artifacts/' + file.sha256
  }
}

export function generateNativePublication(options: {
  base: string
  reviews: string[]
  output: string
  revision: number
  generatedAt: string
}) {
  if (!options.reviews.length) throw new Error('至少需要一个已审核 Native review')
  if (!Number.isSafeInteger(options.revision) || options.revision <= 0 || !isIsoUtc(options.generatedAt)) {
    throw new Error('更新目录 revision 或 generatedAt 无效')
  }
  const basePath = resolve(options.base)
  const base = parsePublication(readJson(basePath))
  if (options.revision <= base.updates.revision) throw new Error('新发布必须使用递增的更新目录 revision')
  if (Date.parse(options.generatedAt) < Date.parse(base.updates.generatedAt)) throw new Error('更新目录生成时间不得回退')
  const baseDirectory = dirname(basePath)
  verifyReleases(base, baseDirectory)
  const imported = options.reviews.map(importOne)
  if (new Set(imported.map(item => item.manifest.commit)).size !== 1
    || new Set(imported.map(item => item.manifest.version)).size !== 1) {
    throw new Error('同一 Native 导入批次必须绑定同一提交与版本')
  }
  if (imported.some(item => Date.parse(item.approval.releasedAt) > Date.parse(options.generatedAt))) {
    throw new Error('更新目录生成时间早于 Native 发布时间')
  }
  const keys = new Set(base.releases.map(entry => JSON.stringify([entry.platform, entry.arch, entry.version, entry.channel])))
  for (const { entry } of imported) {
    const key = JSON.stringify([entry.platform, entry.arch, entry.version, entry.channel])
    if (keys.has(key)) throw new Error('发布记录已存在，禁止静默覆盖：' + key)
    keys.add(key)
  }
  const candidate: Publication = {
    ...base,
    updates: { revision: options.revision, generatedAt: options.generatedAt },
    releases: [...base.releases, ...imported.map(item => item.entry)],
  }
  createReleaseCatalog(candidate)
  const output = resolve(options.output)
  if (lstatSync(output, { throwIfNoEntry: false })) throw new Error('发布清单已存在，禁止静默覆盖')
  mkdirSync(dirname(output), { recursive: true })
  const outputDirectory = publicationDirectory(dirname(output))
  const artifacts = join(outputDirectory, 'artifacts')
  mkdirSync(artifacts, { recursive: true })
  const artifactDirectory = publicationDirectory(artifacts, outputDirectory)
  for (const entry of base.releases) copyArtifacts(entry, baseDirectory, artifactDirectory)
  for (const { entry, directory } of imported) copyArtifacts(entry, directory, artifactDirectory)
  verifyReleases(candidate, outputDirectory)
  writeFileSync(output, JSON.stringify(candidate, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
  return candidate
}

function argumentsOf(argv: string[]) {
  const values = new Map<string, string[]>()
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index]
    const value = argv[index + 1]
    if (!key?.startsWith('--') || !value) throw new Error('参数必须成对出现')
    values.set(key, [...values.get(key) ?? [], value])
  }
  const one = (key: string, required = true) => {
    const entries = values.get(key)
    if (!entries && required) throw new Error('缺少参数 ' + key)
    if (entries && entries.length !== 1) throw new Error('参数不可重复 ' + key)
    return entries?.[0]
  }
  const known = new Set(['--base', '--review', '--output', '--revision', '--generated-at'])
  if ([...values.keys()].some(key => !known.has(key))) throw new Error('存在未知参数')
  return {
    base: one('--base')!,
    reviews: values.get('--review') ?? [],
    output: one('--output')!,
    revision: Number(one('--revision')),
    generatedAt: one('--generated-at')!,
  }
}

function usage() {
  console.log('node --experimental-strip-types scripts/native-publication.ts --base publication.json --review /path/to/release.review.json [--review ...] --output generated/publication.json --revision 2 --generated-at 2027-01-02T00:00:00Z')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.includes('--help')) usage()
    else {
      const options = argumentsOf(process.argv.slice(2))
      const result = generateNativePublication(options)
      console.log('已生成审核发布输入：' + result.releases.length + ' 条版本记录，更新目录 revision ' + result.updates.revision)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
