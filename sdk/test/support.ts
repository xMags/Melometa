import { once } from 'node:events'
import { createServer, request, type IncomingMessage, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { TestContext } from 'node:test'

import {
  addonHandler,
  createAddon,
  type Addon,
  type AddonDefinition,
  type AddonFunctions,
  type HandlerOptions,
} from '../src/index.ts'

export interface Reply {
  status: number
  headers: IncomingMessage['headers']
  bytes: Buffer
  text: string
}

export interface Ask {
  method?: string
  headers?: Record<string, string>
  body?: string
}

/** Starts a server on a free port and stops it after the test. Gives back its address. */
export async function listen(test: TestContext, listener: RequestListener): Promise<string> {
  const server = createServer(listener).listen(0, '127.0.0.1')
  await once(server, 'listening')

  test.after(() => {
    server.close()
    server.closeAllConnections()
  })

  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

/** Makes an addon the way its author would, from a list of what it can do. */
export function makeAddon({ name, logo, ...functions }: AddonDefinition): Addon {
  const addon = createAddon({ name, ...(logo !== undefined && { logo }) })
  for (const [functionName, answer] of Object.entries(functions)) {
    addon[functionName as keyof AddonFunctions](answer as never)
  }
  return addon
}

export function start(
  test: TestContext,
  addon: Omit<AddonDefinition, 'name'>,
  options?: HandlerOptions,
): Promise<string> {
  return listen(test, addonHandler(makeAddon({ name: 'Test addon', ...addon }), options))
}

/** `fetch` tidies addresses and unpacks answers. This sends and shows exactly what is there. */
export async function ask(address: string, { method = 'GET', headers = {}, body }: Ask = {}): Promise<Reply> {
  const answer = await open(address, { method, headers, ...(body !== undefined && { body }) })
  const chunks: Buffer[] = []
  for await (const chunk of answer) chunks.push(chunk)

  const bytes = Buffer.concat(chunks)
  return { status: answer.statusCode ?? 0, headers: answer.headers, bytes, text: bytes.toString('utf8') }
}

/** Resolves as soon as the headers are there. */
export function open(
  address: string,
  { method = 'GET', headers = {}, body }: Ask = {},
): Promise<IncomingMessage> {
  const [origin = '', path = ''] = splitAddress(address)

  return new Promise((resolve, reject) => {
    request(origin, { method, headers, path, agent: false }, resolve).on('error', reject).end(body)
  })
}

export async function askJson(address: string, details?: Ask): Promise<unknown> {
  const { status, text } = await ask(address, details)
  if (status !== 200) throw new Error(`Expected 200 but got ${status}: ${text}`)
  return JSON.parse(text)
}

export function post(value: unknown): Ask {
  return { method: 'POST', body: JSON.stringify(value) }
}

/** Collects what the author would read in the console. */
export function catchLog(test: TestContext): () => string {
  const { mock } = test.mock.method(console, 'error', () => {})
  return () => mock.calls.map((call) => call.arguments.map(String).join(' ')).join('\n')
}

/** A promise that the test resolves itself. */
export function createDeferred<Value>() {
  let resolve: (value: Value) => void = () => {}
  const promise = new Promise<Value>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

function splitAddress(address: string): string[] {
  const pathStart = address.indexOf('/', 'http://'.length)
  return pathStart < 0 ? [address, '/'] : [address.slice(0, pathStart), address.slice(pathStart)]
}
