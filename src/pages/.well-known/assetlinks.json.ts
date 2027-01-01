import type { APIRoute } from 'astro'
import { androidAssetLinks } from '../../lib/deep-links.ts'
import { deepLinks } from '../../lib/site.ts'

export const GET: APIRoute = () => Response.json(androidAssetLinks(deepLinks))
