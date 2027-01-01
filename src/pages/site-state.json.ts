import { manifest, demo, withdrawals, editionSha256, snapshotKey } from '../lib/site.ts'

export function GET() {
  return Response.json({ demo, sequence: manifest.sequence, generated_at: manifest.generated_at, entries: withdrawals.entries, editionSha256, snapshotKey })
}
