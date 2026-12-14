import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventsTable } from './EventsTable'
import {
  ADMIN_VIEWER,
  DONE_EVENT,
  PARTIAL_EVENT,
  SAMPLE_EVENTS,
  SAMPLE_LEAD_ID,
} from '../../stories/fixtures/events'

const meta = {
  title: 'Features/Events/EventsTable',
  component: EventsTable,
  parameters: { viewport: { defaultViewport: 'desktop' } },
  args: {
    events: SAMPLE_EVENTS,
    viewer: ADMIN_VIEWER,
    viewerId: SAMPLE_LEAD_ID,
    onOpen: () => undefined,
  },
} satisfies Meta<typeof EventsTable>

export default meta
type Story = StoryObj<typeof meta>

/** Pending, partial, done, missing KM, draft, frozen, cancelled and with attachment. */
export const AllStatuses: Story = {}

export const WithoutFreezeViewer: Story = { args: { viewer: null } }

export const IncompletePinned: Story = {
  args: {
    events: [PARTIAL_EVENT, DONE_EVENT],
    caption: 'אירועים עם פרטים חסרים',
    incompleteNoticeFor: (event) =>
      event.id === PARTIAL_EVENT.id
        ? { fields: ['שעת סיום', 'ק״מ'], spoken: 'חסרים: שעת סיום · ק״מ' }
        : undefined,
  },
}

export const SearchResults: Story = {
  args: {
    events: [DONE_EVENT, PARTIAL_EVENT],
    foundBy: (event) => (event.id === DONE_EVENT.id ? 'מספר אירוע' : 'כביש'),
  },
}

export const Empty: Story = { args: { events: [] } }
