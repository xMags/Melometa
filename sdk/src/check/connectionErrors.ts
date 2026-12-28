import type { Mistake } from './findings.ts'

const CERTIFICATE_ERROR = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME/
const HUNG_UP_ERROR = /ECONNRESET|EPIPE|UND_ERR_SOCKET|UND_ERR_RES_CONTENT_LENGTH_MISMATCH/

/** Says in plain words why there was no answer. */
export function describeConnectionError(error: unknown): Mistake {
  const code = findCode(error)

  if (code === 'ECONNREFUSED') {
    return {
      text: 'nothing answers at this address',
      fix: 'Start the addon, and check the address and the port (the number after the colon).',
    }
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      text: 'there is no server with this name',
      fix: 'Check the spelling of the address and your internet connection.',
    }
  }

  if (CERTIFICATE_ERROR.test(code)) {
    return {
      text: "the certificate, which proves that an https:// address is real, isn't valid",
      fix: 'Get a certificate for this name that browsers trust, and renew it before it runs out.',
    }
  }

  if (HUNG_UP_ERROR.test(code)) {
    return {
      text: 'the addon hung up before its answer was complete',
      fix: 'Look at what the addon itself logged: it may have crashed during this call.',
    }
  }

  return {
    text: `the connection failed${code && ` (${code})`}`,
    fix: 'Check that the address opens in a browser, and look at what the addon itself logged.',
  }
}

/** `fetch` wraps the real reason once or more, and only the innermost error has the code. */
function findCode(error: unknown): string {
  if (!(error instanceof Error)) return ''
  if ('code' in error && typeof error.code === 'string') return error.code
  return findCode(error.cause)
}
