import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, openSync, readFileSync, readSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'
import { platformKeys } from './platforms.ts'
import { parseEdition, publicUrl, route, type Edition, type SnapshotState } from './protocol.ts'
import { publicationFile } from './publication-path.ts'
import { isIsoUtc, publicDistributionUrl } from './releases.ts'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const label = z.string().trim().min(1)
const approvedFile = z.object({ url: label, file: label, sha256: digest, size: z.int().positive() })
const version = z.object({
  platform: z.enum(platformKeys), arch: label, version: label, channel: z.enum(['direct', 'store']),
  released: z.iso.date(), requirements: label, notes: label, notesUrl: z.string().refine(publicDistributionUrl),
  install: label, upgrade: label,
})
const release = z.discriminatedUnion('state', [
  version.extend({ state: z.enum(['test', 'removed']), reason: label }),
  version.extend({
    state: z.literal('public'), approved: z.literal(true), signature: label,
    commit: z.string().regex(/^[a-f0-9]{40}$/), source: approvedFile, license: z.literal('GPL-3.0-only'),
    package: approvedFile.optional(), store: label.optional(), supportsDealLinks: z.boolean(),
  }),
])
const host = z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/)
const publication = z.object({
  approved: z.literal(true), site: label, editionSha256: digest, hosts: z.array(host),
  feedback: z.boolean(), releases: z.array(release),
  updates: z.object({
    revision: z.int().positive(),
    generatedAt: z.string().refine(isIsoUtc),
  }).strict(),
  previous: z.object({ sequence: z.int().nonnegative(), editionSha256: digest.optional(), entries: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/), revision: z.int().positive(), reason: label,
  })) }),
})
export type Release = z.infer<typeof release>
export type Publication = z.infer<typeof publication>

export function parsePublication(input: unknown) {
  return publication.parse(input)
}

export function sha256(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

export function siteSnapshotKey(
  editionSha256: string, withdrawals: SnapshotState, config?: Pick<Publication, 'updates' | 'releases'>,
) {
  const distribution = config ? [config.updates, config.releases] : []
  const snapshot = [editionSha256, withdrawals, ...distribution]
  const material = JSON.stringify(snapshot, (key, value) => key === 'file' ? undefined : value)
  return sha256(Buffer.from(material))
}

export function fileDigest(path: string, expectedSize?: number) {
  const file = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  const digest = createHash('sha256')
  try {
    const stat = fstatSync(file)
    if (!stat.isFile() || expectedSize !== undefined && stat.size !== expectedSize) throw new Error('制品或源码大小不匹配')
    const buffer = Buffer.alloc(1024 * 1024)
    let size = readSync(file, buffer)
    if (size === 0) throw new Error('发布文件为空')
    while (size > 0) {
      digest.update(buffer.subarray(0, size))
      size = readSync(file, buffer)
    }
    return digest.digest('hex')
  } finally {
    closeSync(file)
  }
}

function assertReal(value: unknown) {
  const text = JSON.stringify(value)
  if (/(?:^|[./"\s])(?:example|invalid|test|localhost|example\.(?:com|org|net))(?=[:/"\s]|$)|合成样刊|合成演示|示例地区|样例授权|演示如何核实/.test(text.toLowerCase())) {
    throw new Error('生产材料含有示例地址或合成内容')
  }
}

function checkLink(value: string, hosts: Set<string>) {
  if (!publicUrl(value) || !hosts.has(new URL(value).host)) throw new Error('发布材料含有未经批准的地址')
}

export function checkContent(edition: Edition, config: Publication) {
  if (edition.home.demo) throw new Error('禁止发布合成样刊')
  if (edition.hasOrphanDetails) throw new Error('未撤回的详情缺少对应卡片')
  if (config.previous.sequence === edition.manifest.sequence && config.previous.editionSha256 !== config.editionSha256) {
    throw new Error('同一发布批次对应不同总包')
  }
  if (Date.parse(edition.manifest.generated_at) > Date.now() + 300000) throw new Error('快照尚未到发布时间')
  assertReal(edition)
  const site = new URL(config.site)
  const media = 'static.' + site.hostname
  const approved = new Set([...config.hosts, site.hostname, media])
  for (const card of edition.home.items) {
    if (Date.parse(card.published_at) > Date.parse(edition.manifest.generated_at)) throw new Error('条目尚未到发布时间')
    if (card.kind !== 'brief' && card.url !== config.site + route(card)) throw new Error('公开地址与内容标识不一致')
    checkLink(card.url, approved)
    if (card.deal?.claim_url) checkLink(card.deal.claim_url, approved)
    const detail = edition.details[card.id]!
    for (const block of detail.blocks) {
      if (block.url) checkLink(block.url, block.type === 'image' ? new Set([media]) : approved)
    }
    for (const reference of [...detail.references, ...detail.timeline?.flatMap(entry => entry.references) ?? []]) {
      checkLink(reference.url, approved)
    }
  }
}

export function verifyReleases(config: Publication, directory: string) {
  const staticOrigin = 'https://static.' + new URL(config.site).hostname
  const ids = new Set<string>()
  const verified = new Map<string, string>()
  function verifyFile(file: z.infer<typeof approvedFile>, version: string) {
    const url = new URL(file.url)
    if (!publicUrl(file.url) || url.origin !== staticOrigin || !url.pathname.split('/').includes(version) || url.search || url.hash) {
      throw new Error('直装包及源码必须来自独立的版本化静态地址')
    }
    if (verified.has(file.url) && verified.get(file.url) !== file.sha256) throw new Error('同一制品地址存在不同摘要')
    const path = publicationFile(directory, file.file)
    if (fileDigest(path, file.size) !== file.sha256) throw new Error('制品或源码摘要不匹配')
    verified.set(file.url, file.sha256)
  }
  for (const entry of config.releases) {
    const key = JSON.stringify([entry.platform, entry.arch, entry.version, entry.channel])
    if (ids.has(key)) throw new Error('重复的发布记录')
    ids.add(key)
    if (entry.state !== 'public') continue
    if (entry.platform === 'harmony' || entry.released > new Date().toISOString().slice(0, 10)) throw new Error('实验平台或未到发布日期')
    checkLink(entry.notesUrl, new Set([new URL(config.site).hostname]))
    if (new URL(entry.notesUrl).search || new URL(entry.notesUrl).hash) throw new Error('更新说明地址不得包含查询或片段')
    verifyFile(entry.source, entry.version)
    if (entry.channel === 'direct') {
      if (!entry.package || entry.store || entry.package.sha256 === entry.source.sha256) throw new Error('直装包与源码需单独核对')
      verifyFile(entry.package, entry.version)
    } else {
      if (!entry.store || entry.package) throw new Error('商店入口不完整')
      checkLink(entry.store, new Set(config.hosts))
      if (new URL(entry.store).search || new URL(entry.store).hash) throw new Error('商店地址不得包含查询或片段')
    }
  }
}

export function loadSite(environment: NodeJS.ProcessEnv) {
  const mode = environment.TIDETRACE_MODE ?? 'demo'
  if (!['demo', 'production'].includes(mode)) throw new Error('TIDETRACE_MODE 仅支持 demo 或 production')
  const demo = mode === 'demo'
  const source = environment.TIDETRACE_EDITION
  const publicationPath = environment.TIDETRACE_PUBLICATION
  if (!demo && (!source || !publicationPath || environment.TIDETRACE_DEMO_APP || environment.TIDETRACE_DEMO_FEEDBACK)) {
    throw new Error('生产构建需要独立的发布快照与审核材料，并清除演示配置')
  }
  const bytes = readFileSync(source || 'contracts/v1/fixtures/edition.json')
  const input = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
  const config = demo ? undefined : parsePublication(JSON.parse(readFileSync(publicationPath!, 'utf8')))
  const site = config?.site ?? 'https://tidetrace.example'
  const domain = new URL(site).hostname
  const api = 'https://api.' + domain
  const edition = parseEdition(input, api, config?.previous)
  let feedback = ''
  let supported: string[] = []
  if (config) {
    if (site !== 'https://' + host.parse(domain) || sha256(bytes) !== config.editionSha256) throw new Error('域名或总包摘要错误')
    assertReal({ site, hosts: config.hosts })
    if (Date.parse(config.updates.generatedAt) > Date.now() + 300000) throw new Error('更新目录尚未到生成时间')
    checkContent(edition, config)
    for (const entry of config.releases) {
      if (entry.state === 'public') assertReal({ source: entry.source.url, url: entry.package?.url ?? entry.store, notes: entry.notesUrl })
    }
    verifyReleases(config, dirname(publicationPath!))
    if (config.feedback) feedback = api + '/feedback'
    supported = config.releases.filter(entry => entry.state === 'public' && entry.supportsDealLinks).map(entry => entry.platform)
  } else {
    const local = environment.TIDETRACE_DEMO_FEEDBACK
    if (local && !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/feedback$/.test(local)) throw new Error('演示反馈仅允许本机测试地址')
    feedback = local ?? ''
    supported = z.array(z.enum(platformKeys)).parse(environment.TIDETRACE_DEMO_APP?.split(',') ?? [])
  }
  const editionSha256 = sha256(bytes)
  const snapshotKey = siteSnapshotKey(editionSha256, edition.withdrawals, config)
  return { demo, site, api, domain, edition, editionSha256, snapshotKey, supported, feedback, releases: config?.releases ?? [], config }
}
