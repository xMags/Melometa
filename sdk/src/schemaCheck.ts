import { checkSingleValue, describeKind } from './check/schemaWords.ts'

export interface Schema {
  $schema?: string
  $id?: string
  $ref?: string
  $defs?: Record<string, Schema>
  title?: string
  description?: string
  examples?: unknown[]
  type?: string
  properties?: Record<string, Schema>
  required?: string[]
  items?: Schema
  enum?: unknown[]
  const?: unknown
  pattern?: string
  format?: string
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  minItems?: number
  oneOf?: Schema[]
  anyOf?: Schema[]
}

/** Schemas by file name, because they point at each other by it. */
export type Schemas = ReadonlyMap<string, Schema>

/** What is wrong at one place, in words for somebody who doesn't know JSON Schema. */
export interface Problem {
  path: string
  text: string
}

/** A broken rule, and what was found instead when that helps. */
export interface Breach {
  path: string
  rule: string
  found?: string
}

interface Place {
  schema: Schema
  fileName: string
  path: string
}

const KNOWN_KEYWORDS = new Set([
  '$schema',
  '$id',
  '$ref',
  '$defs',
  'title',
  'description',
  'examples',
  'type',
  'properties',
  'required',
  'items',
  'enum',
  'const',
  'pattern',
  'format',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'minItems',
  'oneOf',
  'anyOf',
])
const MOST_PROBLEMS = 5

/** Checks a value against a schema such as `search.json` or `items.json#/$defs/song`. */
export function checkAgainstSchema(value: unknown, reference: string, schemas: Schemas): Problem[] {
  const breaches = check(value, find(reference, '', '', schemas), schemas)
  return summarize(breaches)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function check(value: unknown, place: Place, schemas: Schemas): Breach[] {
  const { schema, path } = place
  refuseUnknownKeywords(schema)

  if (schema.type !== undefined && !hasType(value, schema.type)) {
    return [{ path, rule: `must be ${describeType(schema.type)}`, found: describeKind(value) }]
  }

  return [
    ...checkReference(value, place, schemas),
    ...checkSingleValue(value, schema, path),
    ...checkFields(value, place, schemas),
    ...checkEntries(value, place, schemas),
    ...checkChoices(value, place, schemas),
  ]
}

function refuseUnknownKeywords(schema: Schema): void {
  const unknown = Object.keys(schema).find((keyword) => !KNOWN_KEYWORDS.has(keyword))
  if (unknown) throw new Error(`The schema keyword "${unknown}" is not supported`)
}

function checkReference(value: unknown, place: Place, schemas: Schemas): Breach[] {
  if (place.schema.$ref === undefined) return []
  return check(value, find(place.schema.$ref, place.fileName, place.path, schemas), schemas)
}

function find(reference: string, currentFile: string, path: string, schemas: Schemas): Place {
  const [namedFile, pointer = ''] = reference.split('#')
  const fileName = namedFile || currentFile
  const definition = pointer.replace('/$defs/', '')

  const file = schemas.get(fileName)
  const schema = definition ? file?.$defs?.[definition] : file
  if (!schema) throw new Error(`There is no schema "${reference}"`)

  return { schema, fileName, path }
}

function checkFields(value: unknown, place: Place, schemas: Schemas): Breach[] {
  if (!isRecord(value)) return []

  const { schema, path } = place
  const missing = (schema.required ?? [])
    .filter((name) => !Object.hasOwn(value, name))
    .map((name) => ({ path, rule: `has no "${name}"` }))

  const wrong = Object.entries(schema.properties ?? {})
    .filter(([name]) => Object.hasOwn(value, name))
    .flatMap(([name, field]) => {
      const fieldPath = path ? `${path}.${name}` : name
      return check(value[name], { ...place, schema: field, path: fieldPath }, schemas)
    })

  return [...missing, ...wrong]
}

function checkEntries(value: unknown, place: Place, schemas: Schemas): Breach[] {
  const { schema, path } = place
  if (!Array.isArray(value)) return []

  const tooFew =
    value.length < (schema.minItems ?? 0)
      ? [{ path, rule: `must hold at least ${schema.minItems}`, found: `it holds ${value.length}` }]
      : []

  const entrySchema = schema.items
  if (!entrySchema) return tooFew

  const wrong = value.flatMap((entry, index) =>
    check(entry, { ...place, schema: entrySchema, path: `${path}[${index}]` }, schemas),
  )
  return [...tooFew, ...wrong]
}

function checkChoices(value: unknown, place: Place, schemas: Schemas): Breach[] {
  const { schema, path } = place
  const fits = (choice: Schema) => check(value, { ...place, schema: choice }, schemas).length === 0

  const choices = schema.oneOf ?? schema.anyOf
  if (!choices) return []

  if (schema.oneOf && schema.anyOf) throw new Error('A schema with both oneOf and anyOf is not supported')

  const fitting = choices.filter(fits)
  if (fitting.length === 0) return [{ path, rule: describeNoChoice(choices) }]
  if (schema.anyOf || fitting.length === 1) return []

  return [{ path, rule: `holds ${listNames(fitting, 'and')}, but only one of them is allowed` }]
}

function describeNoChoice(choices: Schema[]): string {
  const onlyNamesFields = choices.every((choice) => choice.required)
  return onlyNamesFields ? `holds none of ${listNames(choices, 'or')}` : 'has none of the forms it may have'
}

function listNames(choices: Schema[], lastWord: string): string {
  const names = choices.map((choice) => choice.required?.join(' with ') ?? choice.title ?? 'another form')
  return [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(` ${lastWord} `)
}

function hasType(value: unknown, type: string): boolean {
  switch (type) {
    case 'object':
      return isRecord(value)
    case 'array':
      return Array.isArray(value)
    case 'integer':
      return Number.isInteger(value)
    case 'string':
    case 'number':
    case 'boolean':
      return typeof value === type
    default:
      throw new Error(`The schema type "${type}" is not supported`)
  }
}

function describeType(type: string): string {
  switch (type) {
    case 'object':
      return 'an object with fields, as in { }'
    case 'array':
      return 'a list, as in [ ]'
    case 'integer':
      return 'a whole number'
    case 'string':
      return 'a text'
    case 'boolean':
      return 'true or false'
    default:
      return `a ${type}`
  }
}

/** Says a problem that many entries share only once, and keeps the whole list short. */
function summarize(breaches: Breach[]): Problem[] {
  const problems = groupAlike(breaches).flatMap(describeAlike)
  if (problems.length <= MOST_PROBLEMS) return problems

  const others = problems.length - MOST_PROBLEMS
  const noun = others === 1 ? 'problem' : 'problems'
  const rest = { path: '', text: `and ${others} more ${noun} of other kinds` }
  return [...problems.slice(0, MOST_PROBLEMS), rest]
}

function groupAlike(breaches: Breach[]): Breach[][] {
  const groups = new Map<string, Breach[]>()

  for (const breach of breaches) {
    const kind = `${breach.path.replace(/\[\d+\]/g, '[]')} ${breach.rule}`
    const group = groups.get(kind)
    if (group) group.push(breach)
    else groups.set(kind, [breach])
  }

  return [...groups.values()]
}

function describeAlike([first, ...others]: Breach[]): Problem[] {
  if (!first) return []

  const found = first.found ? `, but ${first.found}` : ''
  const more = others.length > 0 ? `, and ${others.length} more like this` : ''
  return [{ path: first.path, text: `${first.path || 'the answer'} ${first.rule}${found}${more}` }]
}
