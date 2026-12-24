import type { ReactNode } from 'react'
import { ImpersonationBar } from './ImpersonationBar'
import { RolePreviewBar } from './RolePreviewBar'

type StandaloneShellProps = {
  /** After returning to the own account or role. */
  onRestored: () => void
  children: ReactNode
}

/** Pages without navigation (downloads, support). They keep the way back from "view as". */
export function StandaloneShell({ onRestored, children }: StandaloneShellProps) {
  return (
    <div className="shell" data-theme="field">
      <ImpersonationBar onRestored={onRestored} />
      <RolePreviewBar onRestored={onRestored} />
      <main className="shell__main">{children}</main>
    </div>
  )
}
