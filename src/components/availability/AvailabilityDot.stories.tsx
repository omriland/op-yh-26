import type { Meta, StoryObj } from '@storybook/react-vite'
import { AvailabilityDot, AvailabilityStatusMark } from './AvailabilityDot'

const meta = {
  title: 'Features/Availability/AvailabilityDot',
  component: AvailabilityDot,
  args: { status: 'available' },
} satisfies Meta<typeof AvailabilityDot>

export default meta
type Story = StoryObj<typeof meta>

export const Available: Story = {}

export const Unavailable: Story = { args: { status: 'unavailable' } }

export const StatusMarkAvailable: Story = {
  render: () => <AvailabilityStatusMark status="available" />,
}

export const StatusMarkWithReturnCaption: Story = {
  render: () => <AvailabilityStatusMark status="unavailable" caption="חוזר ב-15.01" />,
}
