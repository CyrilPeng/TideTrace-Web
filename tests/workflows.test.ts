import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { parseDocument } from 'yaml'

const directory = '.github/workflows'

test('所有 GitHub Actions 工作流均为有效 YAML', () => {
  const files = readdirSync(directory).filter((name) => /\.ya?ml$/.test(name)).sort()
  assert.ok(files.length > 0)
  for (const name of files) {
    const document = parseDocument(readFileSync(`${directory}/${name}`, 'utf8'))
    assert.deepEqual(document.errors.map((error) => error.message), [], name)
    assert.equal(typeof document.get('name'), 'string', `${name}: missing display name`)
    assert.ok(document.has('on'), `${name}: missing trigger`)
    assert.ok(document.has('jobs'), `${name}: missing jobs`)
  }
})
