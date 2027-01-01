import { items, manifest, publicPages, site } from '../lib/site.ts'
import { route } from '../lib/protocol.ts'
import { xmlResponse } from '../lib/xml.ts'

export function GET() {
  const updates = new Map(items.map(item => [route(item), item.updated_at]))
  const pages = publicPages.map(path => `<url><loc>${site}${path}</loc><lastmod>${updates.get(path) ?? manifest.generated_at}</lastmod></url>`)
  return xmlResponse(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.join('\n')}</urlset>`)
}
