import { CAPABILITIES } from './capabilities.ts'
import type { Addon, AddonDefinition, AddonDetails, AddonFunction } from './types.ts'

const definitions = new WeakMap<object, AddonDefinition>()

/** Starts an addon with its name. What it offers is added one function at a time, before it is served. */
export function createAddon({ name, logo }: AddonDetails): Addon {
  const definition: AddonDefinition = { name, ...(logo !== undefined && { logo }) }
  const functionNames = CAPABILITIES.flatMap(({ functions }) => functions)

  const addon = Object.fromEntries(
    functionNames.map((functionName) => [
      functionName,
      (answer: unknown) => {
        addFunction(definition, functionName, answer)
        return addon
      },
    ]),
  ) as Addon

  definitions.set(addon, definition)
  return addon
}

/** What was put into an addon so far. From here on nothing can be added, because the app is told only once. */
export function closeDefinition(addon: Addon): AddonDefinition {
  const definition = definitions.get(addon)
  if (!definition) throw new Error("This isn't an addon yet. Make one with `createAddon({ name: '...' })`.")

  return Object.freeze(definition)
}

function addFunction(definition: AddonDefinition, name: AddonFunction, answer: unknown): void {
  if (typeof answer !== 'function') {
    throw new Error(`\`addon.${name}\` takes a function. Write \`addon.${name}(() => ...)\` instead.`)
  }
  if (Object.isFrozen(definition)) {
    throw new Error(`\`addon.${name}\` comes too late. Put it above the line that starts the addon.`)
  }
  if (definition[name]) {
    throw new Error(`\`addon.${name}\` is there twice. Only one function can answer it.`)
  }

  Object.assign(definition, { [name]: answer })
}
