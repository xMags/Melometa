import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { checkAgainstSchema } from '../../src/schemaCheck.ts'
import type { Schema } from '../../src/schemaCheck.ts'
import { loadSchemas } from '../../src/schemas.ts'
import { loadSamples, protocolText } from './sampleFiles.ts'

// The JSON blocks of the protocol's text, in their order there. All of them are complete.
const EXAMPLES_IN_TEXT = [
  'manifest',
  'match-request',
  'match',
  'skips',
  'search',
  'artist',
  'album',
  'podcasts',
  'podcast',
  'stations',
  'home',
  'moods',
  'mood',
  'radio-request',
  'radio',
  'import-request',
  'lyrics',
  'items.json#/$defs/song',
]

const schemas = await loadSchemas()
const samples = await loadSamples()

test('every schema has a sample, and every sample a schema', () => {
  const schemaNames = [...schemas.keys()]
    .filter((fileName) => fileName !== 'items.json')
    .map((fileName) => fileName.replace('.json', ''))
  assert.deepEqual([...samples.keys()].sort(), schemaNames.sort())
})

test('every sample fits its schema', () => {
  for (const [name, sample] of samples) {
    assert.deepEqual(checkAgainstSchema(sample, `${name}.json`, schemas), [], name)
  }
})

test('every field of the schemas is in a sample', () => {
  const written = JSON.stringify([...samples.values()])
  const unused = [...schemas.values()].flatMap(listFields).filter((name) => !written.includes(`"${name}":`))
  assert.deepEqual(unused, [])
})

test("the examples in the protocol's text fit the schemas", async () => {
  const text = await readFile(protocolText, 'utf8')
  const blocks = [...text.matchAll(/```json\r?\n(.*?)```/gs)]
  const examples = blocks.map(([, json = '']): unknown => JSON.parse(json))
  assert.equal(examples.length, EXAMPLES_IN_TEXT.length, 'List a new example of the text in this test')

  for (const [index, name] of EXAMPLES_IN_TEXT.entries()) {
    const reference = name.includes('#') ? name : `${name}.json`
    const problems = checkAgainstSchema(examples[index], reference, schemas)
    assert.deepEqual(problems, [], `${name}, example ${index + 1}`)
  }
})

function listFields(schema: Schema): string[] {
  const parts = [...Object.values(schema.properties ?? {}), ...Object.values(schema.$defs ?? {})]
  if (schema.items) parts.push(schema.items)
  return [...Object.keys(schema.properties ?? {}), ...parts.flatMap(listFields)]
}
