#!/usr/bin/env node
import * as fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { createAndFS } from './andfs.js'
import { diskStore } from './stores.js'

const [command, target, dest = '.'] = process.argv.slice(2)
if (!['add', 'get'].includes(command) || !target) {
  console.error(`usage:
  node cli.js add <path>              store a file or directory, print its manifest JSON
  node cli.js get <manifest> [dest]   restore files from a saved manifest JSON

Blocks are kept in ./andfs-data, or the directory in ANDFS_DATA.`)
  process.exit(command ? 1 : 0)
}

const store = await diskStore(process.env.ANDFS_DATA || './andfs-data')
const files = createAndFS({ store })

async function addPath(source) {
  const name = path.basename(path.resolve(source))
  const info = await fs.stat(source)
  if (info.isFile()) {
    const { manifestHash } = await files.add(await fs.readFile(source))
    return { name, manifest: manifestHash }
  }
  if (!info.isDirectory()) throw new Error(`unsupported path: ${source}`)
  const children = []
  for (const entry of (await fs.readdir(source)).sort()) {
    children.push(await addPath(path.join(source, entry)))
  }
  return { name, children }
}

async function restore(node, directory) {
  // Names come from a file someone else may have written.
  if (
    typeof node?.name !== 'string' || !node.name || /[/\\\0]/.test(node.name) ||
    node.name === '.' || node.name === '..'
  ) throw new Error('Invalid name in manifest')
  const output = path.join(directory, node.name)
  if (node.children) {
    await fs.mkdir(output, { recursive: true })
    for (const child of node.children) await restore(child, output)
  } else {
    await fs.mkdir(directory, { recursive: true })
    await fs.writeFile(output, await files.get(node.manifest))
    console.error(`restored ${output}`)
  }
}

if (command === 'add') {
  console.log(JSON.stringify(await addPath(target), null, 2))
} else {
  await restore(JSON.parse(await fs.readFile(target, 'utf8')), dest)
}
