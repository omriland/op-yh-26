import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventStatusTrail } from './EventStatusTrail'

const responders = [
  { id: 'a', status: 'done', name: 'נועה כהן' },
  { id: 'b', status: 'in_progress', name: 'אבי לוי' },
  { id: 'c', status: 'pending', name: 'תמר אברהם' },
] as const

const meta = {
  title: 'Features/Events/EventStatusTrail',
  component: EventStatusTrail,
  args: { status: 'done' },
} satisfies Meta<typeof EventStatusTrail>

export default meta
type Story = StoryObj<typeof meta>

export const Draft: Story = { args: { status: 'draft' } }
export const Pending: Story = { args: { status: 'in_progress', responders: [...responders] } }
export const Partial: Story = {
  args: { status: 'partial', responders: [...responders], missingFields: ['שעת סיום'] },
}
export const Done: Story = {}
export const MissingKm: Story = { args: { status: 'done', missingKm: true } }
export const LeadEnteredAwaitingVolunteers: Story = {
  args: {
    status: 'partial',
    stamp: { label: 'הוזן בהצלחה', tone: 'done', caption: 'ממתין ל־2 מתנדבים' },
    responders: [...responders],
  },
}
