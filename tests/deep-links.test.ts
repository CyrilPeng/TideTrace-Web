import test from 'node:test'
import assert from 'node:assert/strict'
import { androidAssetLinks, appleAppSiteAssociation, loadDeepLinks } from '../src/lib/deep-links.ts'

const fingerprint = Array.from({ length: 32 }, (_, index) => (index + 1).toString(16).padStart(2, '0')).join(':').toUpperCase()

test('演示深链使用明确合成身份并生成两个标准描述文件', () => {
  const config = loadDeepLinks({}, true)
  assert.equal(config.androidPackage, 'com.example.tidetrace')
  assert.equal(config.iosTeam, 'DEMOTEAM00')
  const android = androidAssetLinks(config)
  assert.equal(android[0]!.target.package_name, 'com.example.tidetrace')
  assert.equal(android[0]!.target.sha256_cert_fingerprints.length, 1)
  const apple = appleAppSiteAssociation(config)
  assert.deepEqual(apple.applinks.details[0]!.appIDs, ['DEMOTEAM00.com.example.tidetrace'])
  assert.equal(apple.applinks.details[0]!.components.length, 3)
  assert.ok(!('apps' in apple.applinks))
})

test('生产深链仅接受环境提供的完整正式参数并规范化指纹', () => {
  const environment = {
    TIDETRACE_ANDROID_PACKAGE: 'org.tidetrace.reader',
    TIDETRACE_ANDROID_SHA256: fingerprint.toLowerCase(),
    TIDETRACE_IOS_TEAM_ID: 'ABCDE12345',
    TIDETRACE_IOS_BUNDLE_ID: 'org.tidetrace.reader',
  }
  const config = loadDeepLinks(environment, false)
  assert.equal(config.certificates[0], fingerprint)
  for (const key of Object.keys(environment)) {
    assert.throws(() => loadDeepLinks({ ...environment, [key]: '' }, false), key)
  }
  assert.throws(() => loadDeepLinks({ ...environment, TIDETRACE_IOS_TEAM_ID: 'DEMOTEAM00' }, false))
  assert.throws(() => loadDeepLinks({ ...environment, TIDETRACE_ANDROID_PACKAGE: 'com.example.tidetrace' }, false))
  assert.throws(() => loadDeepLinks({ ...environment, TIDETRACE_ANDROID_SHA256: fingerprint + ',' + fingerprint }, false))
  assert.throws(() => loadDeepLinks({ ...environment, TIDETRACE_ANDROID_SHA256: 'not-a-fingerprint' }, false))
})
