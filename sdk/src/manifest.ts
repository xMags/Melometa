import { CAPABILITIES, isOffered } from './capabilities.ts'
import type { AddonDefinition } from './types.ts'

const PROTOCOL_VERSION = 1

export interface Manifest {
  name: string
  contract: number
  capabilities: string[]
  needsKey?: false
  logo?: string
}

export function buildManifest(
  addon: AddonDefinition,
  needsKey: boolean,
  logoAddress: string | undefined,
): Manifest {
  const offered = CAPABILITIES.filter((capability) => isOffered(addon, capability))

  return {
    name: addon.name,
    contract: PROTOCOL_VERSION,
    capabilities: offered.map(({ name }) => name),
    ...(!needsKey && { needsKey: false }),
    ...(logoAddress && { logo: logoAddress }),
  }
}
