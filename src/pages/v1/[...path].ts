import type { APIRoute, GetStaticPaths } from 'astro'
import { demo, edition, home, items, manifest, withdrawals } from '../../lib/site.ts'

export const getStaticPaths = (() => {
  if (!demo) return []
  const files: [string, unknown][] = [
    ['manifest.json', manifest],
    [manifest.home.slice(4), home],
    [manifest.withdrawals.slice(4), withdrawals],
  ]
  for (const item of items) files.push(['items/' + item.id + '/' + item.revision + '.json', edition.details[item.id]])
  return files.map(([path, payload]) => ({ params: { path }, props: { payload } }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) => Response.json(props.payload)
