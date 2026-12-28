import type { AddonDefinition, AddonFunction } from './types.ts'

export interface Capability {
  name: string
  functions: AddonFunction[]

  /** Pages count with any one of their functions. The others need all of theirs. */
  isCompleteWithOne?: boolean

  /** The capability without which the app takes this one as not there. */
  needs?: 'stream' | 'pages'
}

export const CAPABILITIES: Capability[] = [
  { name: 'match', functions: ['match'], needs: 'stream' },
  { name: 'stream', functions: ['stream'] },
  { name: 'prepare', functions: ['prepare'], needs: 'stream' },
  { name: 'download', functions: ['download'], needs: 'stream' },
  { name: 'skips', functions: ['skips'], needs: 'stream' },
  { name: 'search', functions: ['search'] },
  { name: 'pages', functions: ['artist', 'album', 'playlist'], isCompleteWithOne: true },
  { name: 'podcasts', functions: ['podcasts', 'podcast'], needs: 'stream' },
  { name: 'stations', functions: ['stations'], needs: 'stream' },
  { name: 'home', functions: ['home'] },
  { name: 'moods', functions: ['moods', 'mood'], needs: 'pages' },
  { name: 'radio', functions: ['radio'] },
  { name: 'import', functions: ['import'] },
  { name: 'lyrics', functions: ['lyrics'] },
]

/** Also true when only one function of a pair is there. */
export function isOffered(addon: AddonDefinition, capability: Capability): boolean {
  return capability.functions.some((name) => addon[name] !== undefined)
}
