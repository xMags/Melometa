import { checkAgainstSchema } from '../schemaCheck.ts'
import type { Problem, Schemas } from '../schemaCheck.ts'
import { Connection } from './connection.ts'
import type { Answer, Part, RequestOptions } from './connection.ts'
import type { Findings, Mistake } from './findings.ts'
import { Found } from './found.ts'
import type { CallName, Limits } from './limits.ts'
import type { Place } from './link.ts'

/** Who asks: a listener with the key, a stranger without one, or an impostor with a wrong one. */
export type Caller = 'listener' | 'stranger' | 'impostor'

export interface Call {
  name: CallName
  path: string
  method?: 'GET' | 'POST'
  parameters?: Record<string, string>
  body?: unknown
  caller?: Caller
}

export interface SoundCall {
  name: 'stream' | 'download'
  id: string
  part: Part
  range?: string
  caller?: Caller
}

interface RunParts {
  place: Place
  capabilities: string[]
  connection: Connection
  findings: Findings
  limits: Limits
  schemas: Schemas
}

const WRONG_KEY = 'a-wrong-key-from-the-checker'
const NEEDS_STREAM = ['match', 'prepare', 'download', 'skips', 'podcasts', 'stations']

/** One check of one addon: how to ask it, and what is known about it so far. */
export class Run {
  readonly place: Place
  readonly findings: Findings
  readonly found = new Found()
  readonly #parts: RunParts

  constructor(parts: RunParts) {
    this.place = parts.place
    this.findings = parts.findings
    this.#parts = parts
  }

  /** Whether the app would use a capability: some are worth nothing without `stream`. */
  offers(capability: string): boolean {
    const { capabilities } = this.#parts
    if (!capabilities.includes(capability)) return false
    return !NEEDS_STREAM.includes(capability) || capabilities.includes('stream')
  }

  ask({ name, path, method, parameters, body, caller = 'listener' }: Call): Promise<Answer | Mistake> {
    const key = this.#keyOf(caller)
    const query = parameters ? `?${new URLSearchParams(parameters)}` : ''

    return this.#askFor(name, `${this.place.address}${path}${query}`, {
      ...(method && { method }),
      ...(body !== undefined && { body }),
      ...(key && { headers: { Authorization: `Bearer ${key}` } }),
    })
  }

  /** Asks for sound with the key in the address, because the app's audio player can't send headers. */
  askSound({ name, id, part, range, caller = 'listener' }: SoundCall): Promise<Answer | Mistake> {
    const key = this.#keyOf(caller)
    const query = key ? `?${new URLSearchParams({ access_token: key })}` : ''

    return this.#askFor(name, `${this.place.address}/v1/${name}/${encodeURIComponent(id)}${query}`, {
      part,
      ...(range && { headers: { Range: range } }),
    })
  }

  /** Opens an address as it is, without the key. */
  open(name: CallName, address: string, part?: Part): Promise<Answer | Mistake> {
    return this.#askFor(name, address, part ? { part } : {})
  }

  problemsOf(value: unknown, schema: string): Problem[] {
    return checkAgainstSchema(value, `${schema}.json`, this.#parts.schemas)
  }

  #askFor(
    name: CallName,
    address: string,
    options: Omit<RequestOptions, 'limit'>,
  ): Promise<Answer | Mistake> {
    return this.#parts.connection.ask(address, { ...options, limit: this.#parts.limits[name] })
  }

  #keyOf(caller: Caller): string | undefined {
    if (caller === 'impostor') return WRONG_KEY
    return caller === 'listener' ? this.place.key : undefined
  }
}
