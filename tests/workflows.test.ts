import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { isSeq, parseDocument } from 'yaml'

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

test('站点上传保留深链文件和候选核验材料，正式构建限手动触发', () => {
  for (const [name, job] of [['quality', 'site'], ['release-candidate', 'candidate']] as const) {
    const document = parseDocument(readFileSync(`${directory}/${name}.yml`, 'utf8'))
    const steps = document.getIn(['jobs', job, 'steps'])
    assert.ok(isSeq(steps))
    const actions = steps.toJSON() as Array<{ uses?: string, with?: Record<string, unknown> }>
    const upload = actions.find(step => step.uses?.startsWith('actions/upload-artifact@'))?.with
    assert.equal(upload?.['include-hidden-files'], true)
    assert.ok(String(upload?.path).includes('dist/'))
    if (job === 'candidate') {
      assert.deepEqual(Object.keys(document.toJS().on), ['workflow_dispatch'])
      assert.ok(String(upload?.path).includes('.release-checks/'))
    }
  }
})
