import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cost, dealState, payment, renewal, activeWindow, canLinkFromContent } from '../src/lib/benefits.ts'
import { parseEdition, readWithdrawalState, route, type Edition } from '../src/lib/protocol.ts'

const api = 'https://api.tidetrace.example'
const sample = readFileSync('contracts/v1/fixtures/edition.json', 'utf8')
function fixture(): Edition {
  return JSON.parse(sample)
}

test('v1 同一批次与详情修订，公开路径与 App 共用 ID', () => {
  const edition = parseEdition(fixture(), api)
  assert.equal(edition.home.demo, true)
  assert.equal(edition.home.sequence, 42)
  assert.equal(edition.home.items.length, 14)
  for (const item of edition.home.items) {
    assert.equal(edition.details[item.id]?.revision, item.revision)
    if (item.kind !== 'brief') assert.equal(new URL(item.url).pathname, route(item))
  }
  assert.equal(edition.details.starport?.revision, 2)
  assert.equal(edition.details.signal?.timeline?.length, 3)
})

test('拒绝主版本、同源、批次、修订、署名、时间与危险链接错误', () => {
  const failures: ((value: Edition) => void)[] = [
    value => Object.assign(value.manifest, { major: 2 }),
    value => value.manifest.home = 'https://static.tidetrace.example/v1/releases/42/home.json',
    value => value.manifest.withdrawals = 'https://api.tidetrace.example:8443/v1/releases/42/withdrawals.json',
    value => value.home.sequence++,
    value => value.withdrawals.sequence--,
    value => value.details.letter!.revision++,
    value => delete value.details.harbor,
    value => delete value.home.items.find(item => item.id === 'letter')!.author_id,
    value => value.home.items[0]!.updated_at = '2027-02-30T12:00:00Z',
    value => value.home.items[0]!.published_at = '2026-12-30T10:00:00',
    value => value.home.items.push(value.home.items[0]!),
    value => value.details.pocket!.references.splice(0),
    value => value.details.signal!.blocks.push({ type: 'link', text: '危险', url: 'javascript:alert(1)' }),
    value => value.home.items.find(item => item.deal)!.deal!.claim_url = 'https://name:pass@provider.example/',
  ]
  for (const change of failures) {
    const input = fixture()
    change(input)
    assert.throws(() => parseEdition(input, api), String(change))
  }
})

test('撤回先于首页生效，旧备份、关联消息和置顶均无法恢复被撤内容', () => {
  const input = fixture()
  input.withdrawals.entries.push(...['signal', 'letter'].map(id => ({ id, revision: 5, reason: '撤回' })))
  input.home.sequence++
  const previous = readWithdrawalState(input, api)
  assert.throws(() => parseEdition(input, api))
  const replay = parseEdition(fixture(), api, previous)
  assert.equal(replay.details.signal, undefined)
  assert.equal(replay.home.placements.length, 0)
  assert.ok(!replay.home.messages.some(entry => entry.item_id === 'letter'))
  assert.throws(() => parseEdition(fixture(), api, { ...previous, sequence: 43 }))
})

test('新增类型跳过计数，未公开字段和多余详情不出现在发布投影', () => {
  const input = fixture()
  Object.assign(input.home.items[0]!, { editorNote: '不发布' })
  Object.assign(input.home.items[1]!, { kind: 'unknown' })
  const result = parseEdition(input, api)
  assert.equal(result.skipped, 1)
  assert.equal(result.details.letter, undefined)
  assert.ok(!JSON.stringify(result).includes('不发布'))
})

test('时效为左闭右开，重返前台、未核实、过期和无可信时间时停用', () => {
  const deal = fixture().home.items.find(item => item.id === 'paper')!.deal!
  const end = Date.parse(deal.ends_at!)
  assert.equal(dealState(deal, end - 1), 'verified')
  assert.equal(dealState(deal, end), 'expired')
  assert.equal(dealState(deal, NaN), 'uncertain')
  assert.equal(dealState({ ...deal, ends_at: null }, Date.parse(deal.valid_until!)), 'stale')
  assert.equal(dealState({ ...deal, verified_at: null }, end - 1), 'uncertain')
  for (const status of ['pending', 'paused', 'expired', 'changed'] as const) {
    assert.equal(dealState({ ...deal, status }, end - 1), status)
  }
  const placement = fixture().home.placements[0]!
  assert.ok(activeWindow(placement, Date.parse(placement.starts_at)))
  assert.ok(!activeWindow(placement, Date.parse(placement.ends_at)))
})

test('暂停后同修订清空领取地址，原有正文与出处只能展示文字', () => {
  const input = fixture()
  const card = input.home.items.find(item => item.id === 'paper')!
  const detail = input.details.paper!
  const original = card.deal!.claim_url!
  detail.blocks.push({ type: 'link', text: '原申请入口', url: original })
  detail.references[0]!.url = original
  card.deal!.status = 'paused'
  card.deal!.claim_url = null
  const next = parseEdition(input, api)
  const paused = next.home.items.find(item => item.id === card.id)!
  assert.equal(paused.revision, detail.revision)
  assert.equal(canLinkFromContent(next.details.paper!.blocks.at(-1)!.url!, paused.deal?.claim_url), false)
  assert.equal(canLinkFromContent(next.details.paper!.references[0]!.url, paused.deal?.claim_url), false)
})

test('正文和出处区分普通文章、清空领取地址的福利及等价领取地址', () => {
  const claim = 'https://provider.example/apply'
  const terms = 'https://provider.example/terms'
  const image = 'https://static.tidetrace.example/photo.png'
  for (const url of [claim, terms, image]) {
    assert.equal(canLinkFromContent(url, undefined), true)
    assert.equal(canLinkFromContent(url, null), false)
  }
  for (const url of [claim, claim + '#step', 'https://PROVIDER.example:443/apply', 'https://provider.example/start/../apply']) {
    assert.equal(canLinkFromContent(url, claim), false)
    assert.equal(canLinkFromContent(url, claim + '#offer'), false)
  }
  assert.equal(canLinkFromContent(terms, claim), true)
  assert.equal(canLinkFromContent(image, claim), true)
  assert.equal(canLinkFromContent(claim + '?page=terms', claim + '?page=apply'), true)
})

test('成本按货币最小单位，未知条件独立展示', () => {
  assert.match(cost({ price_minor: 199, currency: 'CNY' }), /1\.99/)
  assert.match(cost({ price_minor: 199, currency: 'JPY' }), /199/)
  assert.match(cost({ price_minor: null, currency: 'CNY' }), /未知/)
  assert.match(payment(null), /未知/)
  assert.match(renewal(null), /未知/)
})
