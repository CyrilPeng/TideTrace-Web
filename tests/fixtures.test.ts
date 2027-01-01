import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { dealState } from '../src/lib/benefits.ts'
import { parseEdition } from '../src/lib/protocol.ts'

const directory = 'contracts/v1/'
const sample = readFileSync(directory + 'fixtures/edition.json', 'utf8')
const api = 'https://api.tidetrace.example'
const suite: { at: string, cases: { name: string, path: string, value: unknown, expect: string }[] } =
  JSON.parse(readFileSync(directory + 'fixtures/cases.json', 'utf8'))

test('离线样刊、失败用例与 Schema 符合跨仓摘要', () => {
  const files = new Set(['edition.schema.json', 'releases.schema.json', 'fixtures/edition.json', 'fixtures/cases.json', 'fixtures/releases.json'])
  for (const row of readFileSync(directory + 'SHA256SUMS', 'utf8').trim().split(/\r?\n/)) {
    const [digest, path] = row.split('  ')
    assert.ok(path && files.delete(path))
    assert.equal(createHash('sha256').update(readFileSync(directory + path)).digest('hex'), digest)
  }
  assert.equal(files.size, 0)
})

for (const scenario of suite.cases) {
  test('v1.0.0 · ' + scenario.name + ' → ' + scenario.expect, () => {
    const input = JSON.parse(sample)
    const segments = scenario.path.slice(1).split('/')
    const key = segments.pop()!
    const target = segments.reduce((parent, field) => parent[field], input)
    target[key] = scenario.value
    if (scenario.expect === 'reject') {
      assert.throws(() => parseEdition(input, api))
      return
    }
    const result = parseEdition(input, api)
    switch (scenario.expect) {
      case 'suppress':
        assert.equal(result.details[String(scenario.value)], undefined)
        assert.ok(!result.home.items.some(item => item.id === scenario.value))
        break
      case 'skip':
        assert.equal(result.skipped, 1)
        assert.equal(result.details[target.id], undefined)
        break
      case 'disable': {
        const card = result.home.items.find(item => item.id === input.home.items[segments[2]!].id)
        assert.ok(card?.deal)
        assert.notEqual(dealState(card.deal, Date.parse(suite.at)), 'verified')
        break
      }
      default:
        assert.fail('未知验收预期 ' + scenario.expect)
    }
  })
}
