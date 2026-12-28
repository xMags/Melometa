import { readdir, readFile } from 'node:fs/promises'
import type { Schema, Schemas } from './schemaCheck.ts'

const schemasFolder = new URL('../schemas/', import.meta.url)

/** The protocol's schemas by file name, such as `search.json`. */
export async function loadSchemas(): Promise<Schemas> {
  const fileNames = await readdir(schemasFolder)
  return new Map(await Promise.all(fileNames.map(loadSchema)))
}

async function loadSchema(fileName: string): Promise<[string, Schema]> {
  const schema: Schema = JSON.parse(await readFile(new URL(fileName, schemasFolder), 'utf8'))
  return [fileName, schema]
}
