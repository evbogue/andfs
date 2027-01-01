import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { createHandler } from './http.js'
import { diskStore } from './stores.js'

const root = await realpath(fileURLToPath(new URL('.', import.meta.url)))
const store = await diskStore(process.env.ANDFS_DATA || './andfs-data')
const handler = createHandler({ store })
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
}

// Only the demo's own top-level pages and modules are public.
async function asset(request) {
  let name
  try {
    name = decodeURIComponent(new URL(request.url).pathname).slice(1) ||
      'index.html'
  } catch {
    return new Response('Bad request', { status: 400 })
  }
  const type = types[path.extname(name)]
  if (!type || !/^[\w-][\w.-]*$/.test(name)) {
    return new Response('Not found', { status: 404 })
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405 })
  }
  const file = path.join(root, name)
  const info = await stat(file).catch(() => undefined)
  if (!info?.isFile()) return new Response('Not found', { status: 404 })
  const body = request.method === 'HEAD'
    ? null
    : Readable.toWeb(createReadStream(file))
  return new Response(body, {
    headers: { 'Content-Type': type, 'Content-Length': String(info.size) },
  })
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const request = new Request(new URL(incoming.url, 'http://localhost'), {
      method: incoming.method,
      headers: incoming.headers,
    })
    const response = await handler(request) ?? await asset(request)
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    if (response.body) {
      await pipeline(Readable.fromWeb(response.body), outgoing)
    } else outgoing.end()
  } catch (error) {
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(error)
    if (outgoing.headersSent) outgoing.destroy()
    else outgoing.writeHead(500).end()
  }
})
server.listen(
  Number(process.env.PORT ?? 8000),
  process.env.HOST || '127.0.0.1',
  () => {
    const { address, port } = server.address()
    console.log(`AndFS listening on http://${address}:${port}/`)
  },
)
