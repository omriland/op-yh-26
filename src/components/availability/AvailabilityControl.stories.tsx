import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import {
  AVAILABILITY_TARGET_AVAILABLE,
  AVAILABILITY_TARGET_UNAVAILABLE,
} from '../../stories/fixtures/shifts'
import { AvailabilityPopoverTrigger, AvailabilityTrigger } from './AvailabilityControl'

/** Saving goes through the offline mock, which rejects writes, so nothing is stored. */
const meta = {
  title: 'Features/Availability/AvailabilityControl',
  component: AvailabilityTrigger,
  args: { target: AVAILABILITY_TARGET_AVAILABLE, onSaved: fn() },
} satisfies Meta<typeof AvailabilityTrigger>

export default meta
type Story = StoryObj<typeof meta>

export const Available: Story = {}

export const UnavailableWithReturnDate: Story = {
  args: { target: AVAILABILITY_TARGET_UNAVAILABLE },
}

export const Compact: Story = { args: { compact: true } }

export const Disabled: Story = {
  args: { disabled: true, disabledCaption: 'אין הרשאה לשנות את הזמינות של מתנדב זה' },
}

export const Popover: Story = {
  render: (args) => (
    <AvailabilityPopoverTrigger
      target={args.target}
      disabled={args.disabled}
      disabledCaption={args.disabledCaption}
      onSaved={args.onSaved}
    />
  ),
  globals: { theme: 'command' },
}
