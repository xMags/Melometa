#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { checkAddon } from './check/index.ts'
import { formatReport } from './check/print.ts'

const HELP = `Tests an addon for Last Music Player by asking it what the app would ask.

  npx last-music-addon check <link or address> [options]

  --key <key>      The key, when you give the address without one
  --query <text>   What to search for, best the title of a song that the addon has
  --json           Print the result as JSON, for other programs
  --help           Show this text

Examples:
  npx last-music-addon check https://music.example.com/my-key/manifest.json
  npx last-music-addon check http://localhost:3000 --key my-key --query "Example Song"

It ends with code 0 when nothing is wrong, 1 when something is, and 2 when it was called the wrong way.`

const SOMETHING_IS_WRONG = 1
const CALLED_WRONG = 2

process.exitCode = await main(process.argv.slice(2))

async function main(words: string[]): Promise<number> {
  const command = readCommand(words)
  if (!command) return explainUse('That is not something this program knows.')

  const {
    values,
    positionals: [action, link, ...others],
  } = command
  if (values.help) return showHelp()
  if (action === undefined) return explainUse()
  if (action !== 'check') return explainUse('The only thing it can do is "check".')
  if (link === undefined || others.length > 0) return explainUse('Give one link or address after "check".')

  const report = await checkAddon({ link, key: values.key, query: values.query }).catch(explainCrash)
  if (!report) return SOMETHING_IS_WRONG

  console.log(values.json ? JSON.stringify(report, null, 2) : formatReport(report, showsColors()))
  return report.count.wrong > 0 ? SOMETHING_IS_WRONG : 0
}

function readCommand(words: string[]) {
  try {
    return parseArgs({
      args: words,
      allowPositionals: true,
      options: {
        key: { type: 'string' },
        query: { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    })
  } catch {
    // What was typed may hold a key, so the error, which quotes it, isn't shown.
    return undefined
  }
}

function showHelp(): number {
  console.log(HELP)
  return 0
}

function explainUse(problem?: string): number {
  console.error(problem ? `${problem}\n\n${HELP}` : HELP)
  return CALLED_WRONG
}

/** The error itself isn't shown, because it may quote an address with the key in it. */
function explainCrash(error: unknown): undefined {
  const name = error instanceof Error ? error.name : 'unknown error'
  console.error(`The checker itself stopped working (${name}), so this says nothing about the addon.`)
}

function showsColors(): boolean {
  return process.stdout.isTTY === true && !process.env.NO_COLOR
}
