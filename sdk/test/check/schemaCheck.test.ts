import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAgainstSchema } from '../../src/schemaCheck.ts'
import type { Schema } from '../../src/schemaCheck.ts'
import { loadSchemas } from '../../src/schemas.ts'

interface Case {
  schema: Schema
  right: unknown[]
  wrong: [unknown, string][]
}

const cases: Record<string, Case> = {
  type: {
    schema: { type: 'string' },
    right: ['', 'a'],
    wrong: [
      [5, 'the answer must be a text, but it is a number'],
      [null, "the answer must be a text, but it is null (leave out what you don't know)"],
      [[], 'the answer must be a text, but it is a list'],
    ],
  },
  integer: {
    schema: { type: 'integer' },
    right: [0, 5],
    wrong: [[1.5, 'the answer must be a whole number, but it is the number 1.5']],
  },
  number: {
    schema: { type: 'number' },
    right: [1.5],
    wrong: [['1', 'the answer must be a number, but it is a text']],
  },
  boolean: {
    schema: { type: 'boolean' },
    right: [true, false],
    wrong: [['true', 'the answer must be true or false, but it is a text']],
  },
  object: {
    schema: { type: 'object' },
    right: [{}],
    wrong: [[[], 'the answer must be an object with fields, as in { }, but it is a list']],
  },
  array: {
    schema: { type: 'array' },
    right: [[]],
    wrong: [[{}, 'the answer must be a list, as in [ ], but it is an object']],
  },
  required: {
    schema: { required: ['title'] },
    right: [{ title: '' }, { title: 'a', other: 1 }],
    wrong: [[{}, 'the answer has no "title"']],
  },
  properties: {
    schema: { properties: { a: { properties: { b: { type: 'string' } } } } },
    right: [{}, { a: {} }, { a: { b: '' } }],
    wrong: [[{ a: { b: true } }, 'a.b must be a text, but it is true']],
  },
  items: {
    schema: { items: { type: 'string' } },
    right: [[], ['a']],
    wrong: [[['a', 1], '[1] must be a text, but it is a number']],
  },
  enum: {
    schema: { enum: ['album', 'ep'] },
    right: ['ep'],
    wrong: [['lp', 'the answer must be one of album, ep, but it is the text "lp"']],
  },
  const: { schema: { const: 1 }, right: [1], wrong: [[2, 'the answer must be 1, but it is 2']] },
  pattern: {
    schema: { pattern: '^[A-Z]{2}$', examples: ['IN'] },
    right: ['US'],
    wrong: [['USA', 'the answer must be written like "IN", but it is the text "USA"']],
  },
  date: {
    schema: { format: 'date' },
    right: ['2024-02-29'],
    wrong: [
      ['2026-02-30', 'the answer must be a real date like "2026-05-04", but it is the text "2026-02-30"'],
      ['4 May', 'the answer must be a real date like "2026-05-04", but it is the text "4 May"'],
    ],
  },
  uri: {
    schema: { format: 'uri' },
    right: ['https://example.com/a.jpg'],
    wrong: [
      [
        '/a.jpg',
        'the answer must be a full address like "https://example.com/picture.jpg", but it is the text "/a.jpg"',
      ],
    ],
  },
  minLength: {
    schema: { minLength: 1 },
    right: ['a'],
    wrong: [['', 'the answer must be at least 1 long, but it is empty']],
  },
  maxLength: {
    schema: { maxLength: 60 },
    right: ['a'.repeat(60), '\u{1f3b5}'.repeat(60)],
    wrong: [
      ['a'.repeat(61), 'the answer must be at most 60 characters long, but it is a text of 61 characters'],
    ],
  },
  minimum: {
    schema: { minimum: 0 },
    right: [0],
    wrong: [[-1, 'the answer must be 0 or more, but it is -1']],
  },
  maximum: {
    schema: { maximum: 9 },
    right: [9],
    wrong: [[10, 'the answer must be 9 or less, but it is 10']],
  },
  exclusiveMinimum: {
    schema: { exclusiveMinimum: 0 },
    right: [1],
    wrong: [[0, 'the answer must be more than 0, but it is 0']],
  },
  minItems: {
    schema: { minItems: 1 },
    right: [[1]],
    wrong: [[[], 'the answer must hold at least 1, but it holds 0']],
  },
  oneOf: {
    schema: { oneOf: [{ required: ['songs'] }, { required: ['albums'] }, { required: ['artists'] }] },
    right: [{ songs: [] }],
    wrong: [
      [{}, 'the answer holds none of songs, albums or artists'],
      [{ songs: [], albums: [] }, 'the answer holds songs and albums, but only one of them is allowed'],
    ],
  },
  anyOf: {
    schema: { anyOf: [{ required: ['a'] }, { required: ['b'] }] },
    right: [{ a: 1 }, { a: 1, b: 2 }],
    wrong: [[{ c: 1 }, 'the answer holds none of a or b']],
  },
  $ref: {
    schema: { $ref: '#/$defs/name', $defs: { name: { type: 'string' } } },
    right: ['a'],
    wrong: [[1, 'the answer must be a text, but it is a number']],
  },
}

for (const [keyword, { schema, right, wrong }] of Object.entries(cases)) {
  test(`${keyword} is checked and explained`, () => {
    for (const value of right) assert.deepEqual(textsOf(value, schema), [])
    for (const [value, text] of wrong) assert.deepEqual(textsOf(value, schema), [text])
  })
}

test('a schema can point at one in another file, which points on inside its own', () => {
  const song: Schema = { properties: { id: { $ref: '#/$defs/id' } } }
  const schemas = new Map<string, Schema>([
    ['page.json', { items: { $ref: 'items.json#/$defs/song' } }],
    ['items.json', { $defs: { song, id: { type: 'string' } } }],
  ])
  assert.deepEqual(checkAgainstSchema([{ id: 1 }], 'page.json', schemas), [
    { path: '[0].id', text: '[0].id must be a text, but it is a number' },
  ])
})

test("what the checker doesn't support is refused instead of ignored", () => {
  const unsupported: Schema = JSON.parse('{ "additionalProperties": false }')
  assert.throws(() => textsOf({}, unsupported), /additionalProperties/)
  assert.throws(() => textsOf('a', { format: 'email' }), /email/)
  assert.throws(() => textsOf('a', { type: 'text' }), /text/)
  assert.throws(() => textsOf('a', { $ref: 'missing.json' }), /missing/)
})

test('the same problem in many entries is said once', () => {
  const songs = Array.from({ length: 13 }, () => ({}))
  const schema: Schema = { properties: { songs: { items: { required: ['title'] } } } }
  assert.deepEqual(textsOf({ songs }, schema), ['songs[0] has no "title", and 12 more like this'])
})

test('only a handful of problems is listed', () => {
  const texts = textsOf({}, { required: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })
  assert.equal(texts.length, 6)
  assert.equal(texts.at(-1), 'and 2 more problems of other kinds')
})

test('a Home row without a list is named in plain words', async () => {
  const rows = [
    { id: 'top', title: 'Top', songs: [] },
    { id: 'empty', title: 'Empty' },
  ]
  const problems = checkAgainstSchema({ rows }, 'home.json', await loadSchemas())
  assert.deepEqual(
    problems.map(({ text }) => text),
    ['rows[1] holds none of songs, albums, artists, playlists or countries'],
  )
})

function textsOf(value: unknown, schema: Schema): string[] {
  return checkAgainstSchema(value, 'test.json', new Map([['test.json', schema]])).map(({ text }) => text)
}
