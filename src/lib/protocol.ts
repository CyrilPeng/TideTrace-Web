import { z } from 'zod'

const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)
const positive = z.int().positive()
const label = z.string().trim().min(1)
const time = z.iso.datetime({ offset: true }).refine(value => /T\d\d:\d\d:\d\d/.test(value) && Number.isFinite(Date.parse(value)))

export function publicUrl(value: string) {
  if (!/^https:\/\//.test(value) || /[\s\\]/.test(value) || !URL.canParse(value)) return false
  const url = new URL(value)
  return !url.username && !url.password && !Array.from(url.searchParams.keys()).some(key =>
    /^(access_token|api[_-]?key|token|secret|password|session|signature|auth)$/i.test(key))
}

const link = z.string().refine(publicUrl, '需要无凭据的公开 HTTPS 地址')
const manifestSchema = z.object({
  major: z.literal(1), sequence: positive, generated_at: time, home: label, withdrawals: label,
})
const removedSchema = z.object({ id: identifier, revision: positive, reason: label })
const withdrawalsSchema = z.object({ sequence: positive, entries: z.array(removedSchema) })
const windowSchema = z.object({ starts_at: time, ends_at: time })
const placementSchema = windowSchema.extend({
  slot: z.enum(['home_lead', 'column_top']), item_id: identifier, label,
})
const messageSchema = windowSchema.extend({
  id: identifier, category: z.enum(['announcement', 'founder', 'update']),
  title: label, text: z.string(), item_id: identifier.optional(), banner: z.boolean(),
})
const homeSchema = z.object({
  sequence: positive, edition_id: identifier, demo: z.boolean().optional(),
  channels: z.array(z.object({ id: identifier, title: label })), items: z.array(z.unknown()),
  placements: z.array(placementSchema), messages: z.array(messageSchema).default([]),
  previous: z.string().regex(/^\/v1\/releases\/[1-9]\d*\/home\.json$/).nullable(),
})
const referenceSchema = z.object({ publisher: label, title: z.string().optional(), url: link, published_at: time })
const timelineSchema = z.object({
  id: identifier, title: label, text: z.string(), at: time, revision: positive, references: z.array(referenceSchema),
})
const blockTypes = ['paragraph', 'heading', 'quote', 'code', 'link', 'image']
const blockSchema = z.object({ type: label, text: z.string().default(''), url: link.optional() })
  .refine(block => !['link', 'image'].includes(block.type) || !!block.url, '链接或图片缺少地址')
const detailSchema = z.object({
  id: identifier, revision: positive, references: z.array(referenceSchema),
  blocks: z.array(blockSchema).transform(blocks => blocks.filter(block => blockTypes.includes(block.type))),
  correction: z.string().nullish(), timeline: z.array(timelineSchema).optional(),
})
const dealSchema = z.object({
  price_minor: z.int().nonnegative().nullable(), currency: z.string().regex(/^[A-Z]{3}$/), region: label, platform: label,
  conditions: label, payment_required: z.boolean().nullable(), auto_renew: z.boolean().nullable(),
  verified_at: time.nullable(), checked_at: time.nullish(), valid_until: time, ends_at: time.nullable(),
  status: z.enum(['verified', 'pending', 'changed', 'expired', 'paused']), claim_url: link.nullable(),
  category: z.string().optional(),
  quota: z.string().optional(), cycle: z.string().optional(), capabilities: z.array(label).optional(), protocols: z.array(label).optional(),
  history: z.array(z.object({ at: time, text: label })).optional(),
  compatibility: z.array(z.object({ task: label, status: label })).optional(),
}).refine(deal => deal.status !== 'verified' || !!(deal.verified_at && deal.claim_url), '已核实福利缺少核实时间或入口')
const kindSchema = z.enum(['brief', 'original', 'opinion', 'notice', 'deal', 'event'])
const cardSchema = z.object({
  id: identifier, revision: positive, kind: kindSchema, channel: identifier, title: label,
  publisher: label, published_at: time, updated_at: time, url: link, ai_assisted: z.boolean(),
  summary: z.string().optional(), byline: label.optional(), author_id: identifier.optional(),
  disclosure: z.string().optional(), tags: z.array(label).optional(), deal: dealSchema.optional(),
  scope: label.optional(), starts_at: time.optional(), ends_at: time.optional(),
})
const withdrawalEnvelope = z.object({ manifest: manifestSchema, withdrawals: withdrawalsSchema })
const envelopeSchema = withdrawalEnvelope.extend({ home: z.unknown(), details: z.unknown() })

export type Card = z.infer<typeof cardSchema>
export type Deal = z.infer<typeof dealSchema>
export type DealCard = Card & { deal: Deal, kind: 'deal' }
export type Detail = z.infer<typeof detailSchema>
export type Reference = z.infer<typeof referenceSchema>
export type Withdrawal = z.infer<typeof removedSchema>
export type Placement = z.infer<typeof placementSchema>
export type Edition = ReturnType<typeof parseEdition>
export type SnapshotState = { sequence: number, entries: Withdrawal[] }

export function isDeal(card: Card): card is DealCard {
  return card.kind === 'deal' && !!card.deal
}

export function route(card: Pick<Card, 'id' | 'kind'>) {
  if (card.kind === 'deal') return '/deals/' + card.id
  if (card.kind === 'event') return '/event/' + card.id
  return '/article/' + card.id
}

function requireUnique(records: { id: string }[], scope: string) {
  if (new Set(records.map(record => record.id)).size !== records.length) throw new Error(scope + ' ID 重复')
}

function indexPath(input: string, api: string) {
  const url = new URL(input, api + '/v1/manifest.json')
  if (url.origin !== api || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('索引地址须与读取入口同源')
  }
  return url.pathname
}

export function readWithdrawalState(input: unknown, api: string, previous?: SnapshotState) {
  const { manifest, withdrawals } = withdrawalEnvelope.parse(input)
  const { sequence } = manifest
  const prefix = '/v1/releases/' + sequence + '/'
  indexPath(manifest.home, api)
  indexPath(manifest.withdrawals, api)
  if (manifest.home !== prefix + 'home.json' || manifest.withdrawals !== prefix + 'withdrawals.json') {
    throw new Error('清单路径与发布序号不匹配')
  }
  if (withdrawals.sequence !== sequence || (previous && sequence < previous.sequence)) throw new Error('撤回批次不一致或发布序号倒退')
  requireUnique(withdrawals.entries, '撤回')
  const removed = new Map(previous?.entries.map(entry => [entry.id, entry]))
  for (const entry of withdrawals.entries) {
    if (entry.revision >= (removed.get(entry.id)?.revision ?? 0)) removed.set(entry.id, entry)
  }
  return { sequence, entries: Array.from(removed.values()) }
}

function validateCard(card: Card, detail: Detail, channels: Set<string>) {
  if (!channels.has(card.channel)) throw new Error('条目引用未知频道')
  if (card.id !== detail.id || card.revision !== detail.revision) throw new Error('详情 ID 或修订不匹配')
  if (Date.parse(card.updated_at) < Date.parse(card.published_at)) throw new Error('更新时间早于首发')
  if (['opinion', 'original'].includes(card.kind) && !(card.byline && card.author_id)) throw new Error('署名条目缺少作者')
  if (card.kind === 'brief' && !detail.references.length) throw new Error('简讯缺少出处')
  if (card.kind === 'event' && !detail.timeline) throw new Error('事件缺少时间线')
  if (card.kind === 'notice' && (!card.scope || !card.starts_at || !card.ends_at || Date.parse(card.starts_at) >= Date.parse(card.ends_at))) {
    throw new Error('公告缺少范围或有效区间')
  }
  if (detail.timeline) {
    requireUnique(detail.timeline, '时间线')
    if (detail.timeline.some(node => node.revision > card.revision)) throw new Error('事件包含尚未发布的节点修订')
  }
  if ((card.kind === 'deal') !== !!card.deal) throw new Error('福利字段与条目类型不匹配')
}

export function parseEdition(input: unknown, api: string, previous?: SnapshotState) {
  const withdrawals = readWithdrawalState(input, api, previous)
  const removed = new Set(withdrawals.entries.map(entry => entry.id))
  const envelope = envelopeSchema.parse(input)
  const home = homeSchema.parse(envelope.home)
  if (home.sequence !== withdrawals.sequence) throw new Error('首页批次不匹配')
  if (home.previous) indexPath(home.previous, api)
  requireUnique(home.channels, '频道')
  requireUnique(home.messages, '消息')
  const channels = new Set(home.channels.map(channel => channel.id))
  const source = envelope.details as Record<string, unknown>
  z.record(identifier, z.unknown()).parse(source)
  const unpaired = new Set(Object.keys(source))
  const details: Record<string, Detail> = Object.create(null)
  const items: Card[] = []
  let skipped = 0
  for (const inputCard of home.items) {
    const { id, kind } = z.object({ id: identifier, kind: label }).parse(inputCard)
    unpaired.delete(id)
    if (removed.has(id)) continue
    if (!kindSchema.safeParse(kind).success) {
      skipped++
      continue
    }
    const card = cardSchema.parse(inputCard)
    const detail = detailSchema.parse(Object.hasOwn(source, id) ? source[id] : undefined)
    validateCard(card, detail, channels)
    items.push(card)
    details[id] = detail
  }
  requireUnique(items, '条目')
  const published = new Set(items.map(item => item.id))
  const placements = home.placements.filter(entry => published.has(entry.item_id))
  const messages = home.messages.filter(entry => !entry.item_id || published.has(entry.item_id))
  const hasOrphanDetails = Array.from(unpaired).some(id => !removed.has(id))
  return { manifest: envelope.manifest, home: { ...home, items, placements, messages }, withdrawals, details, skipped, hasOrphanDetails }
}
