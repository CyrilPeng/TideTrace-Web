import { demo, site } from '../lib/site.ts'

export function GET() {
  return new Response(demo ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\nSitemap: ' + site + '/sitemap.xml\n')
}
