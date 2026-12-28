import { CAPABILITIES, isOffered, type Capability } from './capabilities.ts'
import type { AddonDefinition } from './types.ts'

const LONGEST_NAME = 60

const WHAT_TO_ADD = {
  stream: 'a `stream` function, which gives the sound',
  pages: 'an `artist`, `album` or `playlist` function, which opens what is found there',
}

/** Throws a plain sentence when the addon can't work the way it is written. */
export function checkAddon(addon: AddonDefinition): void {
  checkName(addon.name)

  const offered = CAPABILITIES.filter((capability) => isOffered(addon, capability))
  if (offered.length === 0) {
    throw new Error(
      `"${addon.name}" doesn't offer anything yet. Add a function, such as \`addon.search(...)\`.`,
    )
  }

  for (const capability of offered) checkCapability(addon, capability, offered)
}

function checkName(name: unknown): void {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new Error("The addon needs a name. Add one: `createAddon({ name: 'Kitchen radio' })`.")
  }

  if ([...name].length > LONGEST_NAME) {
    throw new Error(`The addon's name is too long. Use ${LONGEST_NAME} characters or fewer.`)
  }
}

function checkCapability(addon: AddonDefinition, capability: Capability, offered: Capability[]): void {
  const present = capability.functions.filter((name) => addon[name] !== undefined)
  const missing = capability.functions.filter((name) => addon[name] === undefined)

  if (missing.length > 0 && !capability.isCompleteWithOne) {
    throw new Error(`\`${present[0]}\` doesn't work alone. Add a \`${missing[0]}\` function too.`)
  }

  const { needs } = capability
  if (needs && !offered.some(({ name }) => name === needs)) {
    throw new Error(`\`${present[0]}\` doesn't work alone. Add ${WHAT_TO_ADD[needs]}.`)
  }
}
