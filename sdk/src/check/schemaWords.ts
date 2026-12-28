import type { Breach, Schema } from '../schemaCheck.ts'

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const FULL_ADDRESS = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i
const LONGEST_SHOWN_TEXT = 40

/** Checks the rules about a single text or number. */
export function checkSingleValue(value: unknown, schema: Schema, path: string): Breach[] {
  const rules = [...brokenChoiceRules(value, schema)]
  if (typeof value === 'string') rules.push(...brokenTextRules(value, schema))
  if (typeof value === 'number') rules.push(...brokenNumberRules(value, schema))

  return rules.map((rule) => ({ path, rule, found: describeValue(value) }))
}

export function describeKind(value: unknown): string {
  if (value === null) return "it is null (leave out what you don't know)"
  if (Array.isArray(value)) return 'it is a list'

  switch (typeof value) {
    case 'string':
      return 'it is a text'
    case 'number':
      return Number.isInteger(value) ? 'it is a number' : `it is the number ${value}`
    case 'boolean':
      return `it is ${value}`
    default:
      return 'it is an object'
  }
}

function describeValue(value: unknown): string {
  if (typeof value === 'string') return describeText(value)
  if (typeof value === 'number') return `it is ${value}`
  return describeKind(value)
}

/** A long text is never cut in the middle: half a key would slip past the search that hides keys. */
function describeText(text: string): string {
  if (text === '') return 'it is empty'

  const length = countCharacters(text)
  return length > LONGEST_SHOWN_TEXT ? `it is a text of ${length} characters` : `it is the text "${text}"`
}

function* brokenChoiceRules(value: unknown, schema: Schema): Generator<string> {
  if (schema.const !== undefined && value !== schema.const) yield `must be ${JSON.stringify(schema.const)}`
  if (schema.enum && !schema.enum.includes(value)) yield `must be one of ${schema.enum.join(', ')}`
}

function* brokenTextRules(text: string, schema: Schema): Generator<string> {
  const { minLength = 0, maxLength = Infinity, pattern, format } = schema
  const length = countCharacters(text)

  if (length < minLength) yield `must be at least ${minLength} long`
  if (length > maxLength) yield `must be at most ${maxLength} characters long`
  if (pattern !== undefined && !new RegExp(pattern, 'u').test(text)) yield describePattern(schema)
  if (format !== undefined && !hasFormat(text, format)) yield describeFormat(format)
}

function* brokenNumberRules(number: number, schema: Schema): Generator<string> {
  const { minimum = -Infinity, maximum = Infinity, exclusiveMinimum = -Infinity } = schema

  if (number < minimum) yield `must be ${minimum} or more`
  if (number > maximum) yield `must be ${maximum} or less`
  if (number <= exclusiveMinimum) yield `must be more than ${exclusiveMinimum}`
}

function describePattern(schema: Schema): string {
  const example = schema.examples?.[0]
  return example === undefined ? 'is not written the right way' : `must be written like "${example}"`
}

function hasFormat(text: string, format: string): boolean {
  switch (format) {
    case 'date':
      return isDate(text)
    case 'uri':
      return FULL_ADDRESS.test(text) && URL.canParse(text)
    default:
      throw new Error(`The schema format "${format}" is not supported`)
  }
}

function describeFormat(format: string): string {
  return format === 'date'
    ? 'must be a real date like "2026-05-04"'
    : 'must be a full address like "https://example.com/picture.jpg"'
}

function isDate(text: string): boolean {
  if (!DATE.test(text)) return false

  // A day that doesn't exist, such as 30 February, comes back as another one.
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text)
}

function countCharacters(text: string): number {
  return [...text].length
}
