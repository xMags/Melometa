import { cp, rm } from 'node:fs/promises'

// The package brings the protocol's schemas along. They live beside its text, so there is one copy to edit.
const source = new URL('../../protocol/schemas/', import.meta.url)
const target = new URL('../schemas/', import.meta.url)

await rm(target, { recursive: true, force: true })
await cp(source, target, { recursive: true })
