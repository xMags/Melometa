const LOWEST_ERROR_STATUS = 400
const HIGHEST_ERROR_STATUS = 599

/** Throw this to answer with a status and a message of your own. The caller sees both. */
export class AddonError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    if (!isErrorStatus(status)) {
      throw new RangeError(`An AddonError needs a status from 400 to 599, not ${status}.`)
    }

    super(message)
    this.name = 'AddonError'
    this.status = status
  }
}

function isErrorStatus(status: number): boolean {
  return Number.isInteger(status) && status >= LOWEST_ERROR_STATUS && status <= HIGHEST_ERROR_STATUS
}
