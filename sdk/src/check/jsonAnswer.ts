import type { Problem } from '../schemaCheck.ts'
import { failed } from './connection.ts'
import type { Answer } from './connection.ts'
import { about } from './findings.ts'
import type { Mistake } from './findings.ts'
import { contentType, isGood, parseJson, readJson } from './json.ts'
import type { Fields } from './json.ts'
import type { Call, Run } from './run.ts'

export interface JsonCheck {
  subject: string
  /** Which call it is, for the start of a sentence, such as "The album page". */
  title: string
  call: Call
  schema: string
  /** What a 404 means, for calls where having nothing is a fine answer. */
  nothing?: string
}

const SAMPLES = 'https://github.com/xMags/Last-Music-Addons/blob/main/protocol/samples'

/** Makes a call, checks its answer against the protocol, and gives what can be used of it. */
export async function askJson(run: Run, check: JsonCheck): Promise<Fields | undefined> {
  const { subject, title } = check
  const { findings } = run

  const answer = await run.ask(check.call)
  if (failed(answer)) {
    findings.mistake(subject, about(title, answer))
    return undefined
  }

  if (answer.status === 404 && check.nothing) {
    findings.ok(subject, check.nothing)
    return undefined
  }

  const mistakes = isGood(answer)
    ? findMistakes(run, answer, check.schema)
    : [describeStatus(answer.status, run.place.key !== undefined)]
  for (const mistake of mistakes) findings.mistake(subject, about(title, mistake))

  if (mistakes.length === 0) findings.ok(subject, `${title}: the answer is as the protocol says.`)
  return isGood(answer) ? readJson(answer) : undefined
}

export function findMistakes(run: Run, answer: Answer, schema: string): Mistake[] {
  const type = contentType(answer)
  const value = parseJson(answer)

  if (type !== 'application/json') return [describeWrongType(type)]
  if (value === undefined) return [notJson]
  return run.problemsOf(value, schema).map((problem) => describeProblem(problem, schema))
}

export function describeStatus(status: number, sentKey: boolean): Mistake {
  if (status === 401) {
    return sentKey
      ? { text: 'it answers 401 (wrong key) to the right key', fix: 'Accept the same key in every call.' }
      : { text: 'it answers 401 (wrong key) without one', fix: 'Ask for no key, or drop "needsKey": false.' }
  }

  if (status === 404) {
    return {
      text: 'it answers 404 (not there)',
      fix: 'Answer this call, or take its name out of "capabilities". Ids that you list must keep working.',
    }
  }

  if (status >= 500) {
    return {
      text: `it answers ${status}, which means that something broke inside the addon`,
      fix: 'Look at what the addon itself logged for this call.',
    }
  }

  return { text: `it answers ${status} instead of 200`, fix: 'Answer 200 when all is well.' }
}

function describeWrongType(type: string): Mistake {
  return {
    text: type ? `the answer is labelled "${type}" instead of JSON` : 'the answer has no Content-Type',
    fix: 'Send the header "Content-Type: application/json" and a JSON answer.',
  }
}

const notJson: Mistake = {
  text: "the answer is labelled JSON, but it can't be read as JSON",
  fix: "Write it with your language's JSON function instead of putting the text together by hand.",
}

function describeProblem(problem: Problem, schema: string): Mistake {
  const entryIsLeftOut = /\[\d+\] has no "/.test(problem.text)
  const consequence = entryIsLeftOut ? 'The app leaves out entries like that. ' : ''
  return { text: problem.text, fix: `${consequence}Compare your answer with ${SAMPLES}/${schema}.json` }
}
