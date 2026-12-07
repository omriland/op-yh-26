export type PersonalFileAccessCheckResult = 'allowed' | 'denied' | 'error'

export const ACCESS_CHECK_ATTEMPTS = 3

type AccessCheckDeps = {
  fetchAccess: () => Promise<boolean>
  wait: () => Promise<void>
  isActive: () => boolean
  attempts?: number
}

/**
 * Asks the server and retries a failed request. A confirmed true or false is
 * final; a request that keeps failing is 'error', which is not a confirmed no.
 */
export async function checkAccessWithRetry({
  fetchAccess,
  wait,
  isActive,
  attempts = ACCESS_CHECK_ATTEMPTS,
}: AccessCheckDeps): Promise<PersonalFileAccessCheckResult> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return (await fetchAccess()) ? 'allowed' : 'denied'
    } catch {
      if (attempt === attempts || !isActive()) break
      await wait()
    }
  }
  return 'error'
}
