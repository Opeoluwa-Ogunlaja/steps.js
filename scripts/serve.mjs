// Serves docs/ the way GitHub Pages does: under /steps.js/, with 404.html for wrong addresses.
//
//   npm run docs:serve
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
}
const { homepage } = JSON.parse(await readFile('package.json', 'utf8'))
const base = new URL(homepage).pathname
const port = Number(process.env.PORT ?? 4173)

createServer(async (request, response) => {
  const send = (status, type, body) =>
    response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }).end(body)
  let path = '404.html'
  try {
    const { pathname } = new URL(request.url, 'http://localhost')
    if (pathname === '/') return response.writeHead(302, { location: base }).end()
    if (!pathname.startsWith(base)) throw new Error('outside the site')
    path = normalize(decodeURIComponent(pathname.slice(base.length)))
    if (path.startsWith('..')) throw new Error('outside the folder')
    if (path === '.' || pathname.endsWith('/')) path = join(path, 'index.html')
    send(
      200,
      TYPES[extname(path)] ?? 'application/octet-stream',
      await readFile(join('docs', path))
    )
  } catch {
    send(404, TYPES['.html'], await readFile('docs/404.html'))
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}${base}`))
