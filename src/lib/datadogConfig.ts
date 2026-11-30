export const DATADOG_SERVICE = 'yahpaz-web'

export type DatadogBrowserEnv = {
  applicationId?: string
  clientToken?: string
  site?: string
  mode?: string
}

export function datadogBrowserEnabled(env: DatadogBrowserEnv): boolean {
  return Boolean(env.applicationId?.trim() && env.clientToken?.trim())
}

export function datadogSite(site: string | undefined): string {
  return site?.trim() || 'datadoghq.com'
}

export function datadogRumOptions(env: DatadogBrowserEnv & { applicationId: string; clientToken: string }) {
  return {
    applicationId: env.applicationId.trim(),
    clientToken: env.clientToken.trim(),
    site: datadogSite(env.site),
    service: DATADOG_SERVICE,
    env: env.mode === 'production' ? 'production' : 'development',
    sessionSampleRate: 100,
    sessionReplaySampleRate: 100,
    trackResources: true,
    trackUserInteractions: true,
    trackLongTasks: true,
    trackViewsManually: true,
    defaultPrivacyLevel: 'mask' as const,
    enablePrivacyForActionName: true,
  }
}

export function datadogLogsOptions(env: DatadogBrowserEnv & { clientToken: string }) {
  return {
    clientToken: env.clientToken.trim(),
    site: datadogSite(env.site),
    service: DATADOG_SERVICE,
    env: env.mode === 'production' ? 'production' : 'development',
    forwardErrorsToLogs: true,
    forwardConsoleLogs: 'all' as const,
    sessionSampleRate: 100,
  }
}

export type DatadogUserAttributes = {
  id: string
  role: string
  impersonating: 'true' | 'false'
  impersonated_user_id?: string
}

/** Id and role only. Name, email, call sign, and phone stay in the database. */
export function datadogUserAttributes(input: {
  userId: string
  roles: string[]
  impersonation: { actorUserId: string; targetUserId: string } | null
}): DatadogUserAttributes {
  if (input.impersonation) {
    return {
      id: input.impersonation.actorUserId,
      role: input.roles.join(','),
      impersonating: 'true',
      impersonated_user_id: input.impersonation.targetUserId,
    }
  }
  return {
    id: input.userId,
    role: input.roles.join(','),
    impersonating: 'false',
  }
}
