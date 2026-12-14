import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { CLOSED_SHIFT, OPEN_SHIFT } from '../../stories/fixtures/shifts'
import { ShiftOdometerFields } from './ShiftOdometerFields'

const meta = {
  title: 'Features/Shifts/ShiftOdometerFields',
  component: ShiftOdometerFields,
  args: { shift: OPEN_SHIFT, onOpenForm: fn(), onSaved: fn() },
} satisfies Meta<typeof ShiftOdometerFields>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}

export const WithReadings: Story = { args: { shift: CLOSED_SHIFT } }

export const Disabled: Story = {
  args: { disabled: true, disabledReason: 'חלון התיעוד של המשמרת נסגר' },
}
