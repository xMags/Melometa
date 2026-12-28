import type { IncomingMessage } from 'node:http'

import { AddonError } from './addonError.ts'

const LARGEST_BODY_BYTES = 1024 * 1024

export type JsonObject = Record<string, unknown>

export async function readJsonObject(request: IncomingMessage): Promise<JsonObject> {
  const bytes = await readBytes(request)
  const value = parseJson(bytes.toString('utf8'))

  if (!isJsonObject(value)) throw new AddonError(400, 'The request has to hold a JSON object')
  return value
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readBytes(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0

    request.on('data', (chunk: Buffer) => {
      size += chunk.length

      if (size > LARGEST_BODY_BYTES) chunks.length = 0
      else chunks.push(chunk)
    })

    request.on('end', () => {
      // Refused only now, because an answer to a caller that is still sending can get lost on its way.
      if (size > LARGEST_BODY_BYTES) reject(new AddonError(413, 'The request is too large'))
      else resolve(Buffer.concat(chunks))
    })
    request.on('error', reject)
  })
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new AddonError(400, 'The request has to hold a JSON object')
  }
}
