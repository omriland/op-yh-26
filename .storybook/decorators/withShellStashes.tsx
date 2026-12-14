import type { Decorator } from '@storybook/react-vite'
import type { AssignableRole } from '../../src/lib/appRoles'
import { PlantedImpersonation, PlantedRolePreview } from './PlantedShellStashes'

export const withImpersonationStash: Decorator = (Story) => (
  <PlantedImpersonation>
    <Story />
  </PlantedImpersonation>
)

export function withRolePreviewStash(role: AssignableRole): Decorator {
  return (Story) => (
    <PlantedRolePreview role={role}>
      <Story />
    </PlantedRolePreview>
  )
}
