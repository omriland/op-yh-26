import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const adminUsersSource = readFileSync(
  resolve(import.meta.dirname, '../../supabase/functions/admin-users/index.ts'),
  'utf8',
)

describe('admin-users view-as session', () => {
  // supabase-js keeps a verified session on its client and sends every later
  // request with it, so the audit row would be written as the member and refused.
  it('is minted on a client of its own, so the audit row is written with the service key', () => {
    expect(adminUsersSource).toContain('sessionClient.auth.verifyOtp(')
    expect(adminUsersSource).not.toContain('adminClient.auth.verifyOtp(')
    expect(adminUsersSource).toMatch(
      /const sessionClient = createClient\(supabaseUrl, serviceKey, \{\s*auth: \{ persistSession: false, autoRefreshToken: false \},/,
    )
  })
})
