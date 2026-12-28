import { styleText } from 'node:util'
import type { Report, Status } from './index.ts'

const STATUS_WIDTH = 13
const styles = { ok: 'green', warning: 'yellow', wrong: 'red', 'not checked': 'gray' } as const

/** The report as text for a terminal, grouped by subject. */
export function formatReport(report: Report, useColors: boolean): string {
  const subjects = new Set(report.findings.map(({ subject }) => subject))
  const groups = [...subjects].map((subject) => formatSubject(report, subject, useColors))
  const title = report.name ? `${report.name}\n${report.link}` : report.link

  return [title, ...groups, summarize(report)].join('\n\n')
}

/** One sentence that says how it went. */
export function summarize({ count }: Report): string {
  const passed = `${count.ok} ${count.ok === 1 ? 'check' : 'checks'} passed.`

  if (count.wrong > 0) return `${countThings(count.wrong)} to fix. ${passed}`
  if (count.warning > 0) return `It works, with ${countThings(count.warning)} to look at. ${passed}`
  return `Everything works. ${passed}`
}

function formatSubject({ findings }: Report, subject: string, useColors: boolean): string {
  const lines = findings
    .filter((finding) => finding.subject === subject)
    .flatMap(({ status, text, fix }) => {
      const line = `  ${paint(status, useColors)}${text}`
      return fix ? [line, `${' '.repeat(STATUS_WIDTH + 2)}To do: ${fix}`] : [line]
    })
  return [subject, ...lines].join('\n')
}

function paint(status: Status, useColors: boolean): string {
  const label = status.padEnd(STATUS_WIDTH)

  // The caller decides about colours, so styleText must not look at the terminal itself.
  return useColors ? styleText(styles[status], label, { validateStream: false }) : label
}

function countThings(count: number): string {
  return `${count} ${count === 1 ? 'thing' : 'things'}`
}
