import type { Deal } from './protocol.ts'

export const categories = { ai: 'AI 资源', developer: '开发工具', software: '软件', game: '游戏', life: '生活' }
export const states = {
  verified: '已核实', pending: '待复核', changed: '条件已变更', expired: '活动已结束',
  paused: '暂停收录', stale: '核实已过期', uncertain: '时效待确认',
}
export type State = keyof typeof states
export type Timing = Pick<Deal, 'status' | 'verified_at' | 'valid_until' | 'ends_at'>

export function canLinkFromContent(url: string, claim: string | null | undefined) {
  if (claim === undefined) return true
  if (claim === null) return false
  const target = new URL(url)
  const application = new URL(claim)
  return target.origin !== application.origin || target.pathname !== application.pathname || target.search !== application.search
}

export function dealState(deal: Timing, now: number): State {
  if (deal.status === 'expired' || (deal.ends_at && now >= Date.parse(deal.ends_at))) return 'expired'
  if (deal.status !== 'verified') return deal.status
  if (!Number.isFinite(now) || !deal.verified_at || !(Date.parse(deal.verified_at) <= now)) return 'uncertain'
  if (!deal.valid_until || !(now < Date.parse(deal.valid_until))) return 'stale'
  if (deal.ends_at && !Number.isFinite(Date.parse(deal.ends_at))) return 'uncertain'
  return 'verified'
}

export function activeWindow(entry: { starts_at: string, ends_at: string }, now: number) {
  return Date.parse(entry.starts_at) <= now && now < Date.parse(entry.ends_at)
}

export function cost(deal: Pick<Deal, 'price_minor' | 'currency'>) {
  if (deal.price_minor === null) return '费用未知'
  if (deal.price_minor === 0) return '免费（本期）'
  if (!Intl.supportedValuesOf('currency').includes(deal.currency)) return '费用待核实'
  const formatter = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: deal.currency, currencyDisplay: 'code' })
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2
  return formatter.format(deal.price_minor / 10 ** digits)
}

export function payment(value: boolean | null) {
  if (value === null) return '绑卡要求未知'
  return value ? '需要绑卡' : '无需绑卡'
}

export function renewal(value: boolean | null) {
  if (value === null) return '续费条件未知'
  return value ? '自动续费' : '不自动续费'
}

const capabilityNames: Record<string, string> = {
  api: 'API', web: '网页对话', desktop: '桌面端', text: '文本生成', image: '图像生成',
  video: '视频', ci: '持续集成', decision: '决策', embedding: '向量', code: '编程',
}
export function capability(value: string) {
  return Object.hasOwn(capabilityNames, value) ? capabilityNames[value] : value
}

export function compatibility(status: string) {
  if (status === 'incompatible') return '不兼容'
  if (['pending', 'compatible', 'tested', 'verified'].includes(status)) return '待验证'
  return '资料不足'
}

const formatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit',
})
export function dateTime(value: string | null) {
  return value ? formatter.format(new Date(value)).replaceAll('/', '.') : '未提供'
}
