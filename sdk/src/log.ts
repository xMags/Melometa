/** Tells the author what went wrong. The caller never sees it. */
export type Log = (text: string, ...errors: unknown[]) => void

export function createLog(addonName: string): Log {
  return (text, ...errors) => console.error(`${addonName}: ${text}`, ...errors)
}
