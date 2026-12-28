import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { pathToFileURL } from 'node:url'

import { ask, askJson, start } from './support.ts'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>'

test('a logo on this computer is served without the key', async (t) => {
  const file = await makeFile(t, 'picture.SVG', SVG)
  const address = await start(t, { home: () => [], logo: pathToFileURL(file) }, { key: 'k' })

  const logo = await readLogoAddress(address)
  assert.match(logo, /^\/logo\.svg\?v=[0-9a-f]{10}$/)

  const reply = await ask(address + logo)
  assert.equal(reply.status, 200)
  assert.equal(reply.text, SVG)
  assert.equal(reply.headers['content-type'], 'image/svg+xml')
  assert.equal(reply.headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'")
  assert.equal(reply.headers['x-content-type-options'], 'nosniff')

  const head = await ask(address + logo, { method: 'HEAD' })
  assert.equal(head.headers['content-length'], String(SVG.length))
  assert.equal((await ask(address + logo, { method: 'POST' })).status, 405)
})

test('another picture gets another address', async (t) => {
  const addressOf = async (content: string) => {
    const logo = await makeFile(t, 'logo.png', content)
    return readLogoAddress(await start(t, { home: () => [], logo }))
  }

  assert.equal(await addressOf('one'), await addressOf('one'))
  assert.notEqual(await addressOf('one'), await addressOf('two'))
})

test('a logo on the web is named as it is', async (t) => {
  const logo = 'https://example.com/logo.png'
  const address = await start(t, { home: () => [], logo })

  assert.equal(await readLogoAddress(address), logo)
  assert.equal((await ask(`${address}/logo.png`)).status, 404)
})

async function readLogoAddress(address: string): Promise<string> {
  const manifest = (await askJson(`${address}/manifest`)) as { logo: string }
  return manifest.logo
}

async function makeFile(t: TestContext, name: string, content: string): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'addon-logo-'))
  t.after(() => rm(folder, { recursive: true }))

  const path = join(folder, name)
  await writeFile(path, content)
  return path
}
