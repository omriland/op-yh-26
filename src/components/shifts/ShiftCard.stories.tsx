import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { CLOSED_SHIFT, OPEN_SHIFT, SHIFT_WITHOUT_EVENTS } from '../../stories/fixtures/shifts'
import { ShiftCard } from './ShiftCard'

const meta = {
  title: 'Features/Shifts/ShiftCard',
  component: ShiftCard,
  args: { shift: OPEN_SHIFT, onOpen: fn(), onFill: fn() },
  // The card is a list item, so it needs a list around it.
  decorators: [
    (Story) => (
      <ul className="stack-3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof ShiftCard>

export default meta
type Story = StoryObj<typeof meta>

/** No odometer readings yet: the shift waits for documentation. */
export const OpenShift: Story = {}

/** Both readings are in and the event is done. */
export const ClosedShiftWithReadings: Story = { args: { shift: CLOSED_SHIFT } }

export const WithoutEvents: Story = { args: { shift: SHIFT_WITHOUT_EVENTS } }

export const FillDisabled: Story = {
  args: { fillDisabled: true, fillDisabledReason: 'חלון התיעוד של המשמרת נסגר' },
}
