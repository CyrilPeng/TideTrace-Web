import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isDeal, parseEdition } from '../src/lib/protocol.ts'
import { catalogRecord, createOptions, defaults, filterRows, publicSearch, readFilters, comparison } from '../src/lib/catalog.ts'
import { detectPlatform } from '../src/lib/platforms.ts'
import { compatibility } from '../src/lib/benefits.ts'

const sample = JSON.parse(readFileSync('contracts/v1/fixtures/edition.json', 'utf8'))
const edition = parseEdition(sample, 'https://api.tidetrace.example')
const rows = edition.home.items.filter(isDeal).map(catalogRecord)
const options = createOptions(rows)
const when = Date.parse('2027-01-01T12:00:00Z')

test('搜索与筛选区分 API、网页、未知卡要求和过期', () => {
  const find = (filters: Partial<typeof defaults>, query = '') => filterRows(rows, { ...defaults, ...filters }, query, when).map(item => item.id)
  assert.deepEqual(find({ category: 'ai', capability: 'api', payment: 'no', price: 'free' }), ['starport'])
  assert.deepEqual(find({ capability: 'web' }), ['cloud-chat'])
  assert.deepEqual(find({ payment: 'unknown' }), ['ink'])
  assert.deepEqual(find({ status: 'expired' }), ['pixel'])
  assert.deepEqual(find({}, '开发者 openai'), ['starport'])
  assert.deepEqual(find({ sort: 'ending' })[0], 'paper')
  assert.equal(compatibility('verified'), '待验证')
  assert.equal(comparison(rows.find(item => item.id === 'ink')!, when)['续费'], '续费条件未知')
})

test('只分享经过枚举值验证的筛选，忽略私人参数、搜索和比较', () => {
  const filters = readFilters(new URLSearchParams('category=ai&q=secret&region=fake&claim=claimed&payment=no&compare=starport'), options)
  assert.equal(publicSearch(filters, options), '?category=ai&payment=no')
  assert.equal(publicSearch({ ...filters, payment: 'secret' }, options), '?category=ai')
  assert.ok(!JSON.stringify(rows).includes('/apply'))
})

test('手动平台选择可覆盖检测，触屏平板和鸿蒙优先于桌面或 Android', () => {
  assert.equal(detectPlatform('Linux; Android 16; HarmonyOS', 2), 'harmony')
  assert.equal(detectPlatform('Macintosh; Intel Mac OS X', 5), 'ios')
  assert.equal(detectPlatform('Macintosh; Intel Mac OS X', 0), 'macos')
  assert.equal(detectPlatform('Windows NT 10.0', 0), 'windows')
  assert.equal(detectPlatform('Linux; Android', 5), 'android')
  assert.equal(detectPlatform('Linux', 0), 'linux')
  assert.equal(detectPlatform('Unrecognized browser', 0), undefined)
})
