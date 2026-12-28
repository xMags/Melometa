export type Status = 'ok' | 'warning' | 'wrong' | 'not checked'

export interface Finding {
  /** What the check was about, such as "Search". */
  subject: string
  status: Status
  text: string
  /** What to do about it. */
  fix?: string
}

/** Something that went wrong, and what to do about it. */
export interface Mistake {
  text: string
  fix: string
}

const SHORT_KEY_LENGTH = 8
const CONTROL_CHARACTERS = /\p{Cc}+/gu
const PATTERN_CHARACTERS = /[\\^$.*+?()[\]{}|/]/g

/** Starts what went wrong with the thing it happened to. */
export function about(title: string, mistake: Mistake): Mistake {
  return { ...mistake, text: `${title}: ${mistake.text}.` }
}

/** Collects what the checks found, and keeps keys out of it. */
export class Findings {
  readonly #findings: Finding[] = []
  readonly #hidden = new Set<string>()

  ok(subject: string, text: string): void {
    this.#findings.push({ subject, status: 'ok', text })
  }

  warn(subject: string, text: string, fix: string): void {
    this.#findings.push({ subject, status: 'warning', text, fix })
  }

  mistake(subject: string, { text, fix }: Mistake): void {
    this.#findings.push({ subject, status: 'wrong', text, fix })
  }

  skip(subject: string, text: string): void {
    this.#findings.push({ subject, status: 'not checked', text })
  }

  hide(key: string): void {
    for (const form of writtenForms(key)) this.#hidden.add(form)
  }

  show(text: string): void {
    for (const form of writtenForms(text)) this.#hidden.delete(form)
  }

  holdsHidden(text: string): boolean {
    return this.#hide(text) !== text
  }

  /** A text that is safe to print: addons choose parts of it, and it could hold a key or terminal codes. */
  clean(text: string): string {
    return this.#hide(text.replace(CONTROL_CHARACTERS, ' '))
  }

  list(): Finding[] {
    return this.#findings.map((finding) => ({
      ...finding,
      text: this.clean(finding.text),
      ...(finding.fix !== undefined && { fix: this.clean(finding.fix) }),
    }))
  }

  #hide(text: string): string {
    if (this.#hidden.size === 0) return text

    const longestFirst = [...this.#hidden].sort((first, second) => second.length - first.length)
    return text.replace(new RegExp(longestFirst.map(patternOf).join('|'), 'gu'), '<key>')
  }
}

/** A key as it is, and as it looks inside an address. */
function writtenForms(key: string): string[] {
  const encoded = encodeURIComponent(key)
  const inQuery = new URLSearchParams([['', key]]).toString().slice(1)
  return [key, encoded, encoded.toLowerCase(), inQuery].filter(Boolean)
}

/** A very short key counts only as a word of its own, or it would tear holes into every sentence. */
function patternOf(key: string): string {
  const pattern = key.replace(PATTERN_CHARACTERS, '\\$&')
  return key.length < SHORT_KEY_LENGTH ? `(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])` : pattern
}
