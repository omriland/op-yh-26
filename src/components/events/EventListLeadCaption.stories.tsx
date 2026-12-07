import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventListLeadCaption } from './EventListLeadCaption'

const mainLead = { full_name: 'דנה לוי', callsign: 'שלום 5' }

const meta = {
  title: 'Features/Events/EventListLeadCaption',
  component: EventListLeadCaption,
  args: { main: mainLead, showOverflow: true },
} satisfies Meta<typeof EventListLeadCaption>

export default meta
type Story = StoryObj<typeof meta>

export const MainLeadOnly: Story = {}
export const WithSecondaryLeads: Story = {
  args: {
    secondaries: [
      { full_name: 'רונית שמעוני', callsign: 'שלום 7' },
      { full_name: 'עמית כץ', callsign: 'שלום 9' },
    ],
  },
}
export const MobileWithoutOverflow: Story = {
  args: {
    showOverflow: false,
    secondaries: [{ full_name: 'רונית שמעוני', callsign: 'שלום 7' }],
  },
}
export const NoLeadFallback: Story = { args: { main: null } }
