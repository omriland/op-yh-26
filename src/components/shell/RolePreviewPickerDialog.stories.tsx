import type { Meta, StoryObj } from '@storybook/react-vite'
import { RolePreviewPickerDialog } from './RolePreviewPickerDialog'

const meta = {
  title: 'Features/Shell/RolePreviewPickerDialog',
  component: RolePreviewPickerDialog,
  args: {
    open: true,
    onClose: () => undefined,
    onStarted: () => undefined,
  },
} satisfies Meta<typeof RolePreviewPickerDialog>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}

export const Closed: Story = { args: { open: false } }
