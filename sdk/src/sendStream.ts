import type { ServerResponse } from 'node:http'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import type { Log } from './log.ts'

export interface StreamOptions {
  response: ServerResponse

  /** Fires when the caller leaves. */
  signal: AbortSignal
  log: Log
}

/** Sends a stream as fast as the caller takes it. Logs a source that breaks, but not a caller that leaves. */
export async function sendStream(source: Readable, { response, signal, log }: StreamOptions): Promise<void> {
  // Both cases end the pipeline with an error. Only here, before it closes the other side, do they differ.
  source.once('error', (error) => {
    if (!signal.aborted) log('the sound broke off', error)
  })

  await pipeline(source, response)
}
