import { failed } from './connection.ts'
import type { Answer } from './connection.ts'
import { about } from './findings.ts'
import type { Mistake } from './findings.ts'
import type { Call, Caller, Run } from './run.ts'

interface Probe {
  title: string
  ask: (caller: Caller) => Promise<Answer | Mistake>
}

const SUBJECT = 'Key'
const UNKNOWN_ID = 'an-id-from-the-checker'
const EMPTY_PART = { maxBytes: 1, readForMs: 1 }

/** Calls that can be made without giving the addon any real work, best first. */
const harmlessCalls: Record<string, Call> = {
  lyrics: { name: 'lyrics', path: '/v1/lyrics', method: 'POST', body: {} },
  import: { name: 'import', path: '/v1/import', method: 'POST', body: {} },
  radio: { name: 'radio', path: '/v1/radio', method: 'POST', body: {} },
  pages: { name: 'page', path: `/v1/albums/${UNKNOWN_ID}` },
  home: { name: 'home', path: '/v1/home' },
  moods: { name: 'moods', path: '/v1/moods' },
  search: { name: 'search', path: '/v1/search', parameters: { q: '' } },
}
const emptyMatch: Call = { name: 'match', path: '/v1/match', method: 'POST', body: {} }

/** Checks who gets in. Says whether the other calls can be made at all. */
export async function checkKey(run: Run, needsKey: boolean): Promise<boolean> {
  const probes = [...(run.offers('match') ? [matchProbe(run)] : []), ...otherProbe(run)]
  if (!needsKey) return checkOpenAddon(run, probes)

  const strangers = await askAll(probes, 'stranger')
  const everybodyGetsIn = strangers.length > 0 && strangers.every(({ answer }) => letsIn(answer))
  if (everybodyGetsIn) {
    run.findings.warn(
      SUBJECT,
      'It works without a key, so anybody who knows the address can use it.',
      'Answer 401 to a missing or wrong key. If this is what you want, put "needsKey": false in the manifest.',
    )
    return true
  }

  if (!run.place.key) {
    run.findings.mistake(SUBJECT, noKeyGiven)
    run.findings.skip(SUBJECT, 'Everything else: the addon needs a key.')
    return false
  }

  if (await isKeyRefused(probes)) {
    run.findings.mistake(SUBJECT, keyRefused)
    run.findings.skip(SUBJECT, 'Everything else: the addon needs a key that it accepts.')
    return false
  }

  report(run, strangers, 'without a key', 'A missing key is refused with 401.')

  const impostorProbes = run.offers('match') ? probes : [manifestProbe(run), ...probes]
  const impostors = await askAll(impostorProbes, 'impostor')
  report(run, impostors, 'with a wrong key', 'A wrong key is refused with 401.')

  if (run.offers('match')) await checkGoodKey(run)
  return true
}

async function checkOpenAddon(run: Run, probes: Probe[]): Promise<boolean> {
  const answers = await askAll(probes.slice(0, 1), 'stranger')
  const refused = answers.find(({ answer }) => !failed(answer) && answer.status === 401)
  if (!refused) {
    run.findings.ok(SUBJECT, 'It works without a key, as the manifest says.')
    return true
  }

  run.findings.mistake(SUBJECT, {
    text: `The manifest says "needsKey": false, but ${refused.title} answers 401 without a key.`,
    fix: 'Take "needsKey" out of the manifest, or answer without a key.',
  })
  return false
}

/** Only when every call refuses it: an addon that takes it in some calls has a mistake of its own. */
async function isKeyRefused(probes: Probe[]): Promise<boolean> {
  for (const { ask } of probes) {
    const answer = await ask('listener')
    if (failed(answer) || answer.status !== 401) return false
  }
  return probes.length > 0
}

/** The app tests a key with an empty object: 400 says that the key is good and the request isn't. */
async function checkGoodKey(run: Run): Promise<void> {
  const answer = await run.ask(emptyMatch)
  if (failed(answer)) return run.findings.mistake(SUBJECT, about('/v1/match', answer))
  if (answer.status === 400) return run.findings.ok(SUBJECT, 'The key is accepted.')

  run.findings.mistake(SUBJECT, {
    text: `/v1/match answers ${answer.status} to {} with the right key, where the app expects 400.`,
    fix: 'Check the key first (401), then whether there is a "title" (400). The app tests keys that way.',
  })
}

function report(run: Run, results: Awaited<ReturnType<typeof askAll>>, how: string, allFine: string): void {
  const mistakes = results.flatMap(({ title, answer }) => describeEntry(title, answer, how))
  for (const mistake of mistakes) run.findings.mistake(SUBJECT, mistake)
  if (results.length > 0 && mistakes.length === 0) run.findings.ok(SUBJECT, allFine)
}

function describeEntry(title: string, answer: Answer | Mistake, how: string): Mistake[] {
  if (failed(answer)) return [about(`${title} ${how}`, answer)]
  if (answer.status === 401) return []

  return [
    {
      text: `${title} answers ${answer.status} instead of 401 ${how}.`,
      fix: 'Look at the key before anything else in the request, and answer 401 when it is missing or wrong.',
    },
  ]
}

async function askAll(probes: Probe[], caller: Caller) {
  const results = []
  for (const { title, ask } of probes) results.push({ title, answer: await ask(caller) })
  return results
}

function letsIn(answer: Answer | Mistake): boolean {
  if (failed(answer)) return false
  return answer.status < 500 && answer.status !== 401 && answer.status !== 403
}

function matchProbe(run: Run): Probe {
  return { title: emptyMatch.path, ask: (caller) => run.ask({ ...emptyMatch, caller }) }
}

function manifestProbe(run: Run): Probe {
  return { title: '/manifest', ask: (caller) => run.ask({ name: 'manifest', path: '/manifest', caller }) }
}

function otherProbe(run: Run): Probe[] {
  if (run.offers('stream')) {
    return [
      {
        title: '/v1/stream',
        ask: (caller) => run.askSound({ name: 'stream', id: UNKNOWN_ID, part: EMPTY_PART, caller }),
      },
    ]
  }

  const offered = Object.entries(harmlessCalls).find(([capability]) => run.offers(capability))
  if (!offered) return []

  const [, call] = offered
  return [{ title: call.path.replace(UNKNOWN_ID, '{id}'), ask: (caller) => run.ask({ ...call, caller }) }]
}

const keyRefused: Mistake = {
  text: 'The addon answers 401 to the key you gave, so it is wrong or no longer valid.',
  fix: 'Give the link that people use now. If this is that link, look at how the addon compares keys.',
}

const noKeyGiven: Mistake = {
  text: 'The addon asks for a key, and there is none in what you gave.',
  fix: 'Give the whole link that you would paste into the app, or add --key and the key.',
}
