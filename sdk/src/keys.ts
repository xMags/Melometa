import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

import type { HandlerOptions, KeyCheck } from './types.ts'

const BEARER = /^bearer +(\S.*)$/i

/**
 * Turns the `key` option into one check. Undefined when the addon works without keys, which is only so
 * when `key` was left out: one that was meant to come from a setting must not open the addon by missing.
 */
export function createKeyCheck(options: HandlerOptions): KeyCheck | undefined {
  if (!('key' in options)) return undefined

  const { key } = options
  if (typeof key === 'function') return key

  if (typeof key !== 'string' || key.trim() === '') {
    throw new Error('The key is empty. Give one, or leave `key` out when everybody may use the addon.')
  }

  const expected = hash(key)
  return (sent) => timingSafeEqual(hash(sent), expected)
}

export function readKey(request: IncomingMessage, query: URLSearchParams): string | undefined {
  const [, fromHeader] = BEARER.exec(request.headers.authorization ?? '') ?? []

  return fromHeader?.trim() || query.get('access_token') || undefined
}

// Hashes have the same length whatever was sent, which the comparison in constant time requires.
function hash(key: string): Buffer {
  return createHash('sha256').update(key).digest()
}
