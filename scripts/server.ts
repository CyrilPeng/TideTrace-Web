import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import type { AddressInfo } from 'node:net'

const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml',
  '.css': 'text/css', '.txt': 'text/plain', '.svg': 'image/svg+xml',
}

export async function preview(port = 0) {
  const root = resolve('dist')
  const state = JSON.parse(await readFile(resolve(root, 'site-state.json'), 'utf8'))
  const removed = new Set<string>(state.entries.map((entry: { id: string }) => entry.id))
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader('Cache-Control', 'no-store')
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405).end()
      return
    }
    try {
      const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname)
      if (!/^\/[\w./-]*$/.test(path) || path.split('/').includes('..')) throw new Error()
      const address = path.replace(/\/(?:index\.html)?$/, '')
      const object = /^\/v1\/items\/([\w-]+)\/\d+\.json$/.exec(address)
      if (object && removed.has(object[1]!)) {
        response.writeHead(410).end()
        return
      }
      const detail = /^\/(?:article|event|deals)\/([\w-]+)$/.exec(address)
      const status = detail && removed.has(detail[1]!) ? 410 : 200
      const association = path === '/apple-app-site-association'
      const file = resolve(root, '.' + path, association || extname(path) ? '' : 'index.html')
      const mime = association ? 'application/json' : types[extname(file)]
      if (!file.startsWith(root + sep) || !mime) throw new Error()
      const content = await readFile(file)
      response.writeHead(status, { 'Content-Type': mime + '; charset=utf-8' }).end(content)
    } catch {
      const content = await readFile(resolve(root, '404.html')).catch(() => '404')
      response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(content)
    }
  })
  await new Promise<void>((accept, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', accept)
  })
  return {
    origin: 'http://127.0.0.1:' + (server.address() as AddressInfo).port,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}
