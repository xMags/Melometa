import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { networkInterfaces } from 'node:os'

import { closeDefinition } from './createAddon.ts'
import { addonHandler } from './handler.ts'
import type { Addon, RunningAddon, ServeOptions } from './types.ts'

const DEFAULT_PORT = 26900
const DEFAULT_HOST = '127.0.0.1'
const EVERY_ADDRESS = new Set(['0.0.0.0', '::'])

/** Starts the addon and prints the link that people add in Last Music Player. */
export function serve(addon: Addon, options: ServeOptions = {}): Promise<RunningAddon> {
  const running = start(addon, options)

  // Most addons call this without waiting for it. They get one plain line here instead of a stack trace,
  // and whoever does wait still gets the error.
  running.catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  return running
}

async function start(addon: Addon, options: ServeOptions): Promise<RunningAddon> {
  const { port = DEFAULT_PORT, host = DEFAULT_HOST, publicUrl, key } = options
  const publicAddress = publicUrl === undefined ? undefined : checkPublicUrl(publicUrl)

  const server = createServer(addonHandler(addon, options))
  await listen(server, port, host)

  const address = `http://${reachableHost(host)}:${usedPort(server, port)}`
  const link = buildLink(publicAddress ?? address, key)
  console.log(
    `${closeDefinition(addon).name} is running. Add it in Last Music Player with this link: ${link}`,
  )

  return { address, link, close: () => close(server) }
}

function checkPublicUrl(publicUrl: string): string {
  const { protocol } = URL.parse(publicUrl) ?? {}
  if (protocol !== 'https:' && protocol !== 'http:') {
    throw new Error('`publicUrl` has to be a full address, such as https://music.example.com.')
  }

  return publicUrl.replace(/\/+$/, '')
}

async function listen(server: Server, port: number, host: string): Promise<void> {
  server.listen(port, host)

  try {
    await once(server, 'listening')
  } catch (cause) {
    throw new Error(explainListenError(cause, port, host), { cause })
  }
}

function explainListenError(error: unknown, port: number, host: string): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined

  if (code === 'EADDRINUSE') {
    return `Port ${port} is already in use. Stop the program that uses it, or choose another \`port\`.`
  }
  if (code === 'EACCES') return `This computer doesn't allow port ${port}. Choose another \`port\`.`
  if (code === 'EADDRNOTAVAIL' || code === 'ENOTFOUND') {
    return `This computer doesn't have the address ${host}. Choose another \`host\`.`
  }
  return `The addon can't start on port ${port}: ${error instanceof Error ? error.message : error}`
}

function usedPort(server: Server, askedPort: number): number {
  const address = server.address()
  return typeof address === 'object' && address ? address.port : askedPort
}

/** "Every address" is nothing that another device could open, so the link names this computer instead. */
function reachableHost(host: string): string {
  if (EVERY_ADDRESS.has(host)) return homeNetworkAddress() ?? DEFAULT_HOST
  return host.includes(':') ? `[${host}]` : host
}

function homeNetworkAddress(): string | undefined {
  const addresses = Object.values(networkInterfaces())
    .flatMap((network) => network ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address)

  // Virtual machines add networks of their own. Home routers nearly always use this one.
  return addresses.find((address) => address.startsWith('192.168.')) ?? addresses[0]
}

function buildLink(address: string, key: ServeOptions['key']): string {
  if (key === undefined) return `${address}/manifest.json`

  const keyPart = typeof key === 'string' ? encodeURIComponent(key) : '<key>'
  return `${address}/${keyPart}/manifest.json`
}

async function close(server: Server): Promise<void> {
  const closed = once(server, 'close')

  // A live station never ends by itself.
  server.close()
  server.closeAllConnections()
  await closed
}
