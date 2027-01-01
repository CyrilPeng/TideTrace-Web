import { sha256 } from './publication.ts'
import { deals, manifest } from './site.ts'
import { catalogRecord } from './catalog.ts'

export const catalog = JSON.stringify({ sequence: manifest.sequence, records: deals.map(catalogRecord) })
export const catalogDigest = sha256(Buffer.from(catalog))
