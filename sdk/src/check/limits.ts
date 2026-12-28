/** How long the app waits for a call, and the largest answer it reads. */
export interface Limit {
  waitMs: number
  maxBytes: number
}

export type CallName =
  | 'manifest'
  | 'home'
  | 'moods'
  | 'match'
  | 'prepare'
  | 'lyrics'
  | 'skips'
  | 'search'
  | 'page'
  | 'mood'
  | 'podcasts'
  | 'stations'
  | 'radio'
  | 'import'
  | 'stream'
  | 'download'
  | 'picture'

export type Limits = Record<CallName, Limit>

const KB = 1024
const MB = 1024 * KB
const second = 1000
const minute = 60 * second

export const protocolLimits: Limits = {
  manifest: { waitMs: 10 * second, maxBytes: 256 * KB },
  home: { waitMs: 10 * second, maxBytes: 4 * MB },
  moods: { waitMs: 10 * second, maxBytes: 256 * KB },
  match: { waitMs: 15 * second, maxBytes: 256 * KB },
  prepare: { waitMs: 15 * second, maxBytes: 256 * KB },
  lyrics: { waitMs: 15 * second, maxBytes: 256 * KB },
  skips: { waitMs: 15 * second, maxBytes: 256 * KB },
  search: { waitMs: 15 * second, maxBytes: 4 * MB },
  page: { waitMs: 20 * second, maxBytes: 4 * MB },
  mood: { waitMs: 20 * second, maxBytes: 4 * MB },
  podcasts: { waitMs: 20 * second, maxBytes: 4 * MB },
  stations: { waitMs: 20 * second, maxBytes: 4 * MB },
  radio: { waitMs: 20 * second, maxBytes: 4 * MB },
  import: { waitMs: 3 * minute, maxBytes: 16 * MB },
  stream: { waitMs: 30 * second, maxBytes: Infinity },

  // The protocol gives no limit for these two, so these are the checker's own patience.
  download: { waitMs: minute, maxBytes: Infinity },
  picture: { waitMs: 10 * second, maxBytes: Infinity },
}

export function describeWait(waitMs: number): string {
  if (waitMs >= 2 * minute) return `${waitMs / minute} minutes`
  return waitMs === second ? '1 second' : `${waitMs / second} seconds`
}

export function describeSize(bytes: number): string {
  return bytes >= MB ? `${bytes / MB} MB` : `${bytes / KB} KB`
}
