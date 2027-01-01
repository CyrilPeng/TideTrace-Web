import type { DealCard, Deal } from './protocol.ts'
import { categories, capability, cost, dateTime, payment, renewal, states, dealState } from './benefits.ts'

export function catalogRecord(item: DealCard) {
  const { id, title, revision, publisher, disclosure, summary, tags, ai_assisted, deal } = item
  const { claim_url, history, ...terms } = deal
  return {
    id, title, revision, publisher, disclosure, summary, tags, ai_assisted,
    deal: terms,
    provider: claim_url ? new URL(claim_url).hostname : undefined,
    changes: history?.map(entry => entry.text) ?? [],
  }
}
export type RecordRow = ReturnType<typeof catalogRecord>
export type Offer = Omit<Deal, 'claim_url'>
export type Option = { value: string, name: string }
const option = (value: string, name: string) => ({ value, name })
const named = (names: Record<string, string>) => Object.entries(names).map(([value, name]) => option(value, name))

export const defaults = {
  category: '', period: '', price: '', payment: '', renewal: '', status: '', capability: '', protocol: '',
  region: '', platform: '', cycle: '', eligibility: '', sort: '',
}
export type Filters = typeof defaults
export type Facet = keyof Filters
export const facets = Object.keys(defaults) as Facet[]
export const labels: Record<Facet, string> = {
  category: '资源分类', period: '活动类型', price: '费用', payment: '绑卡', renewal: '续费', status: '核实状态',
  capability: '用途', protocol: '协议', region: '地区', platform: '平台', cycle: '刷新周期', eligibility: '资格条件', sort: '排序',
}

export function createOptions(rows: RecordRow[]): Record<Facet, Option[]> {
  function unique(read: (deal: Offer) => string[], display = (value: string) => value) {
    return Array.from(new Set(rows.flatMap(item => read(item.deal)).filter(Boolean)), value => option(value, display(value)))
  }
  return {
    category: named(categories),
    period: named({ ongoing: '长期资源', limited: '限时福利' }),
    price: named({ free: '本期免费', paid: '付费', unknown: '费用未知' }),
    payment: named({ no: '无需绑卡', yes: '需要绑卡', unknown: '绑卡未知' }),
    renewal: named({ no: '不自动续费', yes: '自动续费', unknown: '续费未知' }),
    status: named(states),
    capability: unique(deal => deal.capabilities ?? [], value => capability(value) ?? value),
    protocol: unique(deal => deal.protocols ?? []),
    region: unique(deal => [deal.region]), platform: unique(deal => [deal.platform]),
    cycle: unique(deal => [deal.cycle ?? '']), eligibility: unique(deal => [deal.conditions]),
    sort: named({ latest: '最近核实', ending: '临近截止' }),
  }
}

export function readFilters(params: URLSearchParams, options: ReturnType<typeof createOptions>) {
  const result = { ...defaults }
  for (const field of facets) {
    const value = params.get(field)
    if (value && options[field].some(entry => entry.value === value)) result[field] = value
  }
  return result
}

export function publicSearch(filters: Filters, options: ReturnType<typeof createOptions>) {
  const params = new URLSearchParams()
  for (const field of facets) {
    if (filters[field] && options[field].some(entry => entry.value === filters[field])) params.set(field, filters[field])
  }
  return params.size ? '?' + params.toString() : ''
}

function binary(value: boolean | null) {
  if (value === null) return 'unknown'
  return value ? 'yes' : 'no'
}

function matches(item: RecordRow, filters: Filters, now: number) {
  const { deal } = item
  const price = deal.price_minor === null ? 'unknown' : deal.price_minor === 0 ? 'free' : 'paid'
  const values = {
    period: deal.ends_at ? 'limited' : 'ongoing', category: deal.category, price,
    payment: binary(deal.payment_required), renewal: binary(deal.auto_renew), status: dealState(deal, now),
    region: deal.region, platform: deal.platform, cycle: deal.cycle, eligibility: deal.conditions,
  }
  if (filters.capability && !deal.capabilities?.includes(filters.capability)) return false
  if (filters.protocol && !deal.protocols?.includes(filters.protocol)) return false
  for (const field of Object.keys(values) as (keyof typeof values)[]) {
    if (filters[field] && filters[field] !== values[field]) return false
  }
  return true
}

function deadline(deal: Offer, now: number) {
  return deal.ends_at && Date.parse(deal.ends_at) > now ? Date.parse(deal.ends_at) : Infinity
}

export function filterRows(rows: RecordRow[], filters: Filters, search: string, now: number) {
  const tokens = search.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const results = rows.filter(item => {
    if (!matches(item, filters, now)) return false
    const { deal } = item
    const terms = [item.title, item.summary, item.publisher, item.provider, ...item.tags ?? [], ...item.changes,
      deal.platform, deal.conditions, deal.region, deal.cycle, deal.quota, payment(deal.payment_required), renewal(deal.auto_renew),
      ...deal.protocols ?? [], ...deal.capabilities?.map(capability) ?? []].join(' ').toLowerCase()
    return tokens.every(token => terms.includes(token))
  })
  if (filters.sort === 'latest') results.sort((left, right) => Date.parse(right.deal.verified_at ?? '1970-01-01') - Date.parse(left.deal.verified_at ?? '1970-01-01'))
  if (filters.sort === 'ending') results.sort((left, right) => deadline(left.deal, now) - deadline(right.deal, now))
  return results
}

export function comparison(item: RecordRow, now: number) {
  const { deal } = item
  return {
    '核实状态': states[dealState(deal, now)], '额度': deal.quota || '未披露', '刷新周期': deal.cycle || '未提供',
    '费用': cost(deal), '绑卡': payment(deal.payment_required), '续费': renewal(deal.auto_renew),
    '地区': deal.region, '平台': deal.platform, '条件': deal.conditions,
    '用途': deal.capabilities?.map(capability).join('、') || '未提供', 'API 协议': deal.protocols?.join('、') || '未确认',
    '最近核实': dateTime(deal.verified_at), '核实有效至': dateTime(deal.valid_until),
    '活动截止': deal.ends_at ? dateTime(deal.ends_at) : '未设固定截止', '利益披露': item.disclosure || '未提供',
    '提供方': item.provider || item.publisher, '修订': String(item.revision),
  }
}
