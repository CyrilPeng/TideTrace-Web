import type { APIRoute } from 'astro'
import { releaseCatalog } from '../../lib/site.ts'

export const GET: APIRoute = () => Response.json(releaseCatalog, {
  headers: { 'Cache-Control': 'public, max-age=60, stale-if-error=300' },
})
