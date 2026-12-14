import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventTypeLabel } from './EventTypeLabel'

const meta = {
  title: 'Features/Events/EventTypeLabel',
  component: EventTypeLabel,
  args: { event: { event_type: { name: 'תאונת דרכים' }, is_cancelled: false } },
} satisfies Meta<typeof EventTypeLabel>

export default meta
type Story = StoryObj<typeof meta>

export const Body: Story = {}
export const Section: Story = { args: { as: 'section' } }
export const Cancelled: Story = {
  args: { event: { event_type: { name: 'תאונת דרכים' }, is_cancelled: true } },
}
export const ShiftReport: Story = {
  args: { event: { event_type: { name: 'תאונת דרכים' }, is_cancelled: false, origin: 'shift' } },
}
export const MissingTypeFallback: Story = {
  args: { event: { event_type: null, is_cancelled: false }, fallback: 'אירוע' },
}
