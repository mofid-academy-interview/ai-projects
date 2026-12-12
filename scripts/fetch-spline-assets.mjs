import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const outputDirectory = new URL('../docs/assets/spline/', import.meta.url)
const assets = [
  {
    name: 'scene.splinecode',
    source: 'https://prod.spline.design/kZDDjO5HuC9GJUM2/scene.splinecode',
    sha256: '4e31d7ef0b54fd02e2dd373f18f89c32003ce6d9220a996e09c94efa4c7c31f9',
  },
  {
    name: 'process.wasm',
    source: 'https://unpkg.com/@splinetool/modelling-wasm@1.12.51/build/process.wasm',
    sha256: 'c87c49d7941dc4a039c75062836fb4f34029b996648d35295e41b7f221e35a2b',
  },
]

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

await mkdir(outputDirectory, { recursive: true })
await Promise.all(assets.map(async ({ name, source, sha256 }) => {
  const destination = new URL(name, outputDirectory)
  const existing = await readFile(destination).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
  if (existing && digest(existing) === sha256) return

  const response = await fetch(source, { signal: AbortSignal.timeout(25_000) })
  if (!response.ok) throw new Error(`Could not download ${name} (HTTP ${response.status})`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (digest(bytes) !== sha256) throw new Error(`Unexpected checksum for ${name}`)
  await writeFile(destination, bytes)
}))
