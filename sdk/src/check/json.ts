import { isRecord } from '../schemaCheck.ts'
import type { Answer } from './connection.ts'

export type Fields = Record<string, unknown>

/** The object an answer holds, or nothing when it isn't one. */
export function readJson(answer: Answer): Fields | undefined {
  const value = parseJson(answer)
  return isRecord(value) ? value : undefined
}

export function parseJson(answer: Answer): unknown {
  try {
    return JSON.parse(Buffer.from(answer.bytes).toString('utf8'))
  } catch {
    return undefined
  }
}

export function contentType(answer: Answer): string {
  return (answer.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
}

export function isGood(answer: Answer): boolean {
  return answer.status >= 200 && answer.status < 300
}

export function textOf(entry: Fields | undefined, name: string): string | undefined {
  const value = entry?.[name]
  return typeof value === 'string' && value !== '' ? value : undefined
}

export function recordsOf(value: unknown): Fields[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}
