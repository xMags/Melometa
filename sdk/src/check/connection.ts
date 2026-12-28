import type { Mistake } from './findings.ts'
import { describeSize, describeWait } from './limits.ts'
import type { Limit } from './limits.ts'
import { describeConnectionError } from './connectionErrors.ts'

export interface Answer {
  status: number
  headers: Headers
  bytes: Uint8Array
  /** Whether the addon finished, instead of the checker hanging up. */
  ended: boolean
}

/** How much to read of an answer that may be long or endless. */
export interface Part {
  maxBytes: number
  readForMs: number
}

export interface RequestOptions {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: unknown
  limit: Limit
  part?: Part
}

type Reading = Pick<Answer, 'bytes' | 'ended'>

const USER_AGENT = 'last-music-addon-check'

export function failed(result: Answer | Mistake): result is Mistake {
  return 'fix' in result
}

/** Asks one thing at a time, as the app would, and always hangs up afterwards. */
export class Connection {
  requests = 0
  readonly #stop: AbortSignal | undefined

  constructor(stop?: AbortSignal) {
    this.#stop = stop
  }

  async ask(address: string, options: RequestOptions): Promise<Answer | Mistake> {
    this.#stop?.throwIfAborted()
    this.requests += 1

    const hangUp = new AbortController()
    const timer = setTimeout(() => hangUp.abort(), options.limit.waitMs)

    try {
      const response = await fetch(address, this.#prepare(options, hangUp.signal))
      if (isRedirect(response)) return describeRedirect(response, address)

      const reading = options.part
        ? await readPart(response, options.part, timer)
        : await readWhole(response, options.limit.maxBytes)
      if (!reading) return tooLarge(options.limit)

      return { status: response.status, headers: response.headers, ...reading }
    } catch (error) {
      this.#stop?.throwIfAborted()
      return hangUp.signal.aborted ? tooSlow(options.limit) : describeConnectionError(error)
    } finally {
      clearTimeout(timer)
      hangUp.abort()
    }
  }

  #prepare({ method = 'GET', headers, body }: RequestOptions, hangUp: AbortSignal): RequestInit {
    return {
      method,
      redirect: 'manual',
      signal: this.#stop ? AbortSignal.any([this.#stop, hangUp]) : hangUp,
      headers: {
        'User-Agent': USER_AGENT,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }
  }
}

/** Reads everything, or gives nothing when that is more than the app reads. */
async function readWhole(response: Response, maxBytes: number): Promise<Reading | undefined> {
  const chunks: Uint8Array[] = []
  let size = 0

  for await (const chunk of response.body ?? []) {
    size += chunk.length
    if (size > maxBytes) return undefined
    chunks.push(chunk)
  }

  return { bytes: Buffer.concat(chunks), ended: true }
}

/** Reads the start. The wait is over with the first bytes; from then on only the part's own time counts. */
async function readPart(response: Response, part: Part, waiting: NodeJS.Timeout): Promise<Reading> {
  const reader = response.body?.getReader()
  if (!reader) return { bytes: new Uint8Array(), ended: true }

  const chunks: Uint8Array[] = []
  let size = 0
  let hungUp = false
  let timer: NodeJS.Timeout | undefined

  const hangUp = async () => {
    hungUp = true
    await reader.cancel()
  }

  while (size < part.maxBytes) {
    const { done, value } = await reader.read()
    if (done) break

    clearTimeout(waiting)
    timer ??= setTimeout(hangUp, part.readForMs)
    chunks.push(value)
    size += value.length
  }

  clearTimeout(timer)
  const ended = size < part.maxBytes && !hungUp
  if (!ended) await reader.cancel()
  return { bytes: Buffer.concat(chunks).subarray(0, part.maxBytes), ended }
}

function isRedirect(response: Response): boolean {
  return response.status >= 300 && response.status < 400
}

function describeRedirect(response: Response, address: string): Mistake {
  const location = response.headers.get('location') ?? ''
  const target = URL.canParse(location, address) ? new URL(location, address).origin : 'nowhere'
  const place = target === new URL(address).origin ? 'another path on the same server' : target

  return {
    text: `the answer is a redirect (${response.status}) to ${place}, and the app never follows one`,
    fix: 'Answer at this address itself, or give people the address it leads to.',
  }
}

function tooSlow({ waitMs }: Limit): Mistake {
  return {
    text: `there was no full answer within ${describeWait(waitMs)}, and the app waits no longer`,
    fix: 'Answer sooner, for example by keeping what you looked up for the next time.',
  }
}

function tooLarge({ maxBytes }: Limit): Mistake {
  return {
    text: `the answer is larger than ${describeSize(maxBytes)}, and the app reads no more than that`,
    fix: 'Send fewer entries.',
  }
}
