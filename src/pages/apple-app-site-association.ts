import type { APIRoute } from 'astro'
import { appleAppSiteAssociation } from '../lib/deep-links.ts'
import { deepLinks } from '../lib/site.ts'

export const GET: APIRoute = () => Response.json(appleAppSiteAssociation(deepLinks))
