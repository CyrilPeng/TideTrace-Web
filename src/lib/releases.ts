import { z } from 'zod'
import { publicUrl } from './protocol.ts'
import type { Publication } from './publication.ts'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const clientVersion = z.string().trim().max(64).regex(/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+)?$/)
  .refine(value => (value.match(/-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)(?:\+|$)/)?.[1]?.length ?? 0) <= 40)

export function isIsoUtc(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false
  const parsed = new Date(value)
  if (!Number.isFinite(Date.parse(value))) return false
  return parsed.toISOString() === value || parsed.toISOString() === value.replace('Z', '.000Z')
}

const utc = z.string().refine(isIsoUtc, '需要带毫秒或不带小数的 ISO UTC 时间')

export function publicDistributionUrl(value: string) {
  if (!publicUrl(value)) return false
  const url = new URL(value)
  if (url.search || url.hash) return false
  const hostname = url.hostname.toLowerCase()
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(hostname)) return false
  return !/(?:^|\.)(?:localhost|local|internal|lan|home|corp)$/.test(hostname)
}

const https = z.string().max(2048).refine(publicDistributionUrl, '需要无凭据、非私有地址的公开 HTTPS 域名')
const item = z.object({
  platform: z.enum(['android', 'ios', 'windows', 'macos', 'linux']),
  arch: z.string().trim().min(1).max(16),
  version: clientVersion,
  channel: z.enum(['direct', 'store']),
  releasedAt: utc,
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  url: https,
  sha256: digest.optional(),
  size: z.int().positive().optional(),
  notesUrl: https,
  supportsDealLinks: z.boolean(),
}).strict().superRefine((entry, context) => {
  const url = new URL(entry.url)
  if (entry.channel === 'direct') {
    if (!entry.sha256 || !entry.size) context.addIssue({ code: 'custom', message: '直装包必须提供 SHA-256 与正整数大小' })
    if (url.search || url.hash || !url.pathname.split('/').includes(entry.version)) {
      context.addIssue({ code: 'custom', message: '直装包地址必须包含版本路径且不带查询或片段' })
    }
  } else if (entry.sha256 !== undefined || entry.size !== undefined) {
    context.addIssue({ code: 'custom', message: '商店记录必须省略直装包摘要与大小' })
  }
})

export const releaseCatalogSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.int().positive(),
  generatedAt: utc,
  releases: z.array(item).max(100),
}).strict().superRefine((catalog, context) => {
  const keys = new Set<string>()
  for (const entry of catalog.releases) {
    const key = JSON.stringify([entry.platform, entry.arch, entry.version, entry.channel])
    if (keys.has(key)) context.addIssue({ code: 'custom', message: '更新目录包含重复发布记录' })
    keys.add(key)
  }
})

export type ReleaseCatalog = z.infer<typeof releaseCatalogSchema>
export type PublicRelease = ReleaseCatalog['releases'][number]

export function parseReleaseCatalog(input: unknown, previous?: ReleaseCatalog) {
  const next = releaseCatalogSchema.parse(input)
  if (Buffer.byteLength(JSON.stringify(next)) > 512 * 1024) throw new Error('更新目录超过客户端大小限制')
  if (previous) {
    if (next.revision < previous.revision) throw new Error('更新目录修订不得回退')
    if (Date.parse(next.generatedAt) < Date.parse(previous.generatedAt)) throw new Error('更新目录生成时间不得回退')
    if (next.revision === previous.revision && JSON.stringify(next) !== JSON.stringify(previous)) {
      throw new Error('同一更新目录修订不得对应不同内容')
    }
  }
  return next
}

export function emptyReleaseCatalog(revision: number, generatedAt: string): ReleaseCatalog {
  return parseReleaseCatalog({ schemaVersion: 1, revision, generatedAt: new Date(generatedAt).toISOString(), releases: [] })
}

export function createReleaseCatalog(config: Publication): ReleaseCatalog {
  const releases: PublicRelease[] = config.releases.filter(entry => entry.state === 'public').map(entry => {
    const direct = entry.channel === 'direct'
    if (direct && !entry.package || !direct && !entry.store) throw new Error('公开更新记录缺少渠道地址')
    if (entry.platform === 'harmony') throw new Error('实验平台不进入客户端更新目录')
    return {
      platform: entry.platform,
      arch: entry.arch,
      version: entry.version,
      channel: entry.channel,
      releasedAt: entry.released + 'T00:00:00Z',
      commit: entry.commit,
      url: direct ? entry.package!.url : entry.store!,
      ...(direct ? { sha256: entry.package!.sha256, size: entry.package!.size } : {}),
      notesUrl: entry.notesUrl,
      supportsDealLinks: entry.supportsDealLinks,
    }
  }).sort((left, right) => right.releasedAt.localeCompare(left.releasedAt)
    || left.platform.localeCompare(right.platform) || left.arch.localeCompare(right.arch))
  if (releases.some(entry => Date.parse(entry.releasedAt) > Date.parse(config.updates.generatedAt))) {
    throw new Error('更新目录生成时间早于版本发布日期')
  }
  return parseReleaseCatalog({
    schemaVersion: 1,
    revision: config.updates.revision,
    generatedAt: config.updates.generatedAt,
    releases,
  })
}
