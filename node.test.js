import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import * as fs from 'node:fs/promises'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { createAndFS, SIZE } from './andfs.js'
import { diskStore } from './stores.js'

const run = promisify(execFile)
const temporary = async (t) => {
  const directory = await fs.mkdtemp(path.join(tmpdir(), 'andfs-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  return directory
}
const script = (name) => path.join(import.meta.dirname, name)

test('CLI stores a directory and restores the same bytes', async (t) => {
  const root = await temporary(t)
  const env = { ...process.env, ANDFS_DATA: path.join(root, 'store') }
  const large = new Uint8Array(SIZE + 5).fill(7)
  await fs.mkdir(path.join(root, 'in/sub'), { recursive: true })
  await fs.writeFile(path.join(root, 'in/a.txt'), 'hello')
  await fs.writeFile(path.join(root, 'in/sub/b.bin'), large)
  const added = await run(process.execPath, [
    script('cli.js'),
    'add',
    path.join(root, 'in'),
  ], { env })
  const manifest = path.join(root, 'manifest.json')
  await fs.writeFile(manifest, added.stdout)
  const out = path.join(root, 'out')
  await run(process.execPath, [script('cli.js'), 'get', manifest, out], { env })
  assert.equal(await fs.readFile(path.join(out, 'in/a.txt'), 'utf8'), 'hello')
  assert.deepEqual(
    new Uint8Array(await fs.readFile(path.join(out, 'in/sub/b.bin'))),
    large,
  )

  const { children } = JSON.parse(added.stdout)
  await fs.writeFile(
    manifest,
    JSON.stringify({ ...children[0], name: '../escaped' }),
  )
  await assert.rejects(
    run(process.execPath, [script('cli.js'), 'get', manifest, out], { env }),
    /Invalid name/,
  )
})

test('server reads stored files and serves only the demo', async (t) => {
  const data = await temporary(t)
  const files = createAndFS({ store: await diskStore(data) })
  const { manifestHash } = await files.add(new TextEncoder().encode('hello'))
  const child = spawn(process.execPath, [script('serve.js')], {
    env: { ...process.env, ANDFS_DATA: data, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  const origin = await new Promise((resolve, reject) => {
    child.once('exit', () => reject(new Error('Server did not start')))
    child.stdout.on('data', (text) => {
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(String(text))
      if (match) resolve(match[0])
    })
  })
  const media = await fetch(origin + '/media/' + manifestHash)
  assert.equal(await media.text(), 'hello')
  const range = await fetch(origin + '/media/' + manifestHash, {
    headers: { range: 'bytes=1-3' },
  })
  assert.equal(range.status, 206)
  assert.equal(await range.text(), 'ell')
  const page = await fetch(origin + '/')
  assert.match(page.headers.get('content-type'), /^text\/html/)
  assert.match(await page.text(), /<html|<!doctype/i)
  const js = await fetch(origin + '/frontend.js', { method: 'HEAD' })
  assert.equal(js.status, 200)
  assert.match(js.headers.get('content-type'), /javascript/)
  // Raw paths, because fetch resolves dot segments before sending.
  const status = (target) =>
    new Promise((resolve, reject) => {
      get(origin, { path: target }, (response) => {
        response.resume()
        resolve(response.statusCode)
      }).on('error', reject)
    })
  for (
    const target of [
      '/package.json',
      '/.git/config',
      '/..%2fandfs.js',
      '/node_modules/trystero/index.js',
      '/andfs-data/blocks/' + manifestHash,
    ]
  ) assert.equal(await status(target), 404, target)
})
