import { z } from 'zod'

const applicationId = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/)
const teamId = z.string().regex(/^[A-Z0-9]{10}$/)
const fingerprint = z.string().regex(/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/)

function productionIdentity(demo: boolean, values: unknown) {
  if (!demo && /example|demo|invalid|localhost|(?:00:){31}00/i.test(JSON.stringify(values))) {
    throw new Error('生产深链配置仍包含演示身份')
  }
}

export function loadDeepLinks(environment: NodeJS.ProcessEnv, demo: boolean) {
  const androidPackage = demo ? 'com.example.tidetrace' : environment.TIDETRACE_ANDROID_PACKAGE
  const iosBundle = demo ? 'com.example.tidetrace' : environment.TIDETRACE_IOS_BUNDLE_ID
  const iosTeam = demo ? 'DEMOTEAM00' : environment.TIDETRACE_IOS_TEAM_ID
  const certificates = demo ? ['00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF']
    : (environment.TIDETRACE_ANDROID_SHA256 ?? '').split(/[\s,]+/).filter(Boolean)
  const input = {
    androidPackage: applicationId.parse(androidPackage),
    iosBundle: applicationId.parse(iosBundle),
    iosTeam: teamId.parse(iosTeam),
    certificates: z.array(fingerprint).min(1).parse(certificates.map(value => value.toUpperCase())),
  }
  if (new Set(input.certificates).size !== input.certificates.length) throw new Error('Android 深链证书指纹重复')
  productionIdentity(demo, input)
  return input
}

export function androidAssetLinks(config: ReturnType<typeof loadDeepLinks>) {
  return [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: config.androidPackage,
      sha256_cert_fingerprints: config.certificates,
    },
  }]
}

export function appleAppSiteAssociation(config: ReturnType<typeof loadDeepLinks>) {
  return {
    applinks: {
      details: [{
        appIDs: [config.iosTeam + '.' + config.iosBundle],
        components: ['/article/*', '/event/*', '/deals/*'].map(path => ({ '/': path })),
      }],
    },
  }
}
