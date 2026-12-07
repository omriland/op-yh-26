import type { Meta, StoryObj } from '@storybook/react-vite'
import { RolePreviewBar } from './RolePreviewBar'
import { withRolePreviewStash } from '../../../.storybook/decorators/withShellStashes'

const meta = {
  title: 'Features/Shell/RolePreviewBar',
  component: RolePreviewBar,
  args: { onRestored: () => undefined },
} satisfies Meta<typeof RolePreviewBar>

export default meta
type Story = StoryObj<typeof meta>

export const PreviewingResponder: Story = { decorators: [withRolePreviewStash('responder')] }

export const PreviewingShiftLead: Story = { decorators: [withRolePreviewStash('shift_lead')] }

export const PreviewingAdmin: Story = { decorators: [withRolePreviewStash('admin')] }

/** With no preview in progress the component renders nothing. */
export const NotPreviewing: Story = {}
