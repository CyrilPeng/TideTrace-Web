import { catalog } from '../../lib/catalog-data.ts'

export function GET() {
  return new Response(catalog, { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
}
