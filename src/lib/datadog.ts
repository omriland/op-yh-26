import {
  redactLogMessage,
  scrubTelemetryEvent,
  type TelemetryEvent,
} from '../../supabase/functions/_shared/datadogPrivacy'
import {
  datadogBrowserEnabled,
  datadogLogsOptions,
  datadogRumOptions,
  datadogUserAttributes,
  type DatadogBrowserEnv,
} from './datadogConfig'
import { readImpersonationStash } from './impersonationStash'

type Sdk = {
  rum: typeof import('@datadog/browser-rum').datadogRum
  logs: typeof import('@datadog/browser-logs').datadogLogs
}

let loading: Promise<Sdk | null> | null = null

function browserEnv(): DatadogBrowserEnv {
  return {
    applicationId: import.meta.env.VITE_DATADOG_APPLICATION_ID as string | undefined,
    clientToken: import.meta.env.VITE_DATADOG_CLIENT_TOKEN as string | undefined,
    site: import.meta.env.VITE_DATADOG_SITE as string | undefined,
    mode: import.meta.env.MODE,
  }
}

/** Load the browser SDK only when the public tokens are set. */
function loadSdk(): Promise<Sdk | null> | null {
  const env = browserEnv()
  if (!datadogBrowserEnabled(env)) return null
  if (!loading) {
    const applicationId = env.applicationId!.trim()
    const clientToken = env.clientToken!.trim()
    loading = Promise.all([import('@datadog/browser-rum'), import('@datadog/browser-logs')])
      .then(([rumMod, logsMod]) => {
        rumMod.datadogRum.init({
          ...datadogRumOptions({ ...env, applicationId, clientToken }),
          beforeSend: (event) => {
            scrubTelemetryEvent(event as TelemetryEvent)
            return true
          },
        })
        logsMod.datadogLogs.init({
          ...datadogLogsOptions({ ...env, clientToken }),
          beforeSend: (event) => {
            event.message = redactLogMessage(event.message)
            scrubTelemetryEvent(event as TelemetryEvent)
            return true
          },
        })
        return { rum: rumMod.datadogRum, logs: logsMod.datadogLogs }
      })
      .catch(() => null)
  }
  return loading
}

export function initDatadog(): void {
  void loadSdk()
}

export function startDatadogView(path: string): void {
  void loadSdk()?.then((sdk) => sdk?.rum.startView(path))
}

export function identifyDatadogUser(input: { userId: string; roles: string[] }): void {
  void loadSdk()?.then((sdk) => {
    if (!sdk) return
    const stash = readImpersonationStash()
    const user = datadogUserAttributes({
      userId: input.userId,
      roles: input.roles,
      impersonation: stash
        ? { actorUserId: stash.actorUserId, targetUserId: stash.targetUserId }
        : null,
    })
    sdk.rum.setUser(user)
    sdk.logs.setUser(user)
  })
}

export function resetDatadogUser(): void {
  void loadSdk()?.then((sdk) => {
    sdk?.rum.clearUser()
    sdk?.logs.clearUser()
  })
}
