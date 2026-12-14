import { useEffect, useState, type ReactNode } from 'react'
import type { AssignableRole } from '../../src/lib/appRoles'
import {
  clearImpersonationStash,
  writeImpersonationStash,
} from '../../src/lib/impersonationStash'
import { clearRolePreviewStash, writeRolePreviewStash } from '../../src/lib/rolePreviewStash'

// The shell bars read what the app keeps in sessionStorage. These wrappers plant a
// fake entry for one story and remove it afterwards. Nothing is signed in or sent.

export function PlantedImpersonation({ children }: { children: ReactNode }) {
  useState(() =>
    writeImpersonationStash({
      actorAccessToken: 'story-token',
      actorRefreshToken: 'story-token',
      actorUserId: 'story-super_admin',
      targetUserId: 'story-responder',
      targetFullName: 'נועה כהן',
      targetCallsign: 'אלפא 2',
      startedAt: '2026-11-18T19:00:00Z',
    }),
  )
  useEffect(() => clearImpersonationStash, [])
  return <>{children}</>
}

export function PlantedRolePreview({ role, children }: { role: AssignableRole; children: ReactNode }) {
  useState(() => writeRolePreviewStash(role))
  useEffect(() => clearRolePreviewStash, [])
  return <>{children}</>
}
