import type { Meta, StoryObj } from '@storybook/react-vite'
import { UserPresenceDot } from './UserPresenceDot'

const meta = {
  title: 'Features/Admin/UserPresenceDot',
  component: UserPresenceDot,
  parameters: { auth: { role: 'admin' } },
} satisfies Meta<typeof UserPresenceDot>

export default meta
type Story = StoryObj<typeof meta>

export const ActiveNow: Story = { args: { status: 'now' } }
export const RecentlyActive: Story = { args: { status: 'recent' } }
