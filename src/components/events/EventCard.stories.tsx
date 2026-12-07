import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { EventCard } from './EventCard'
import {
  ADMIN_VIEWER,
  ATTACHMENT_EVENT,
  CANCELLED_EVENT,
  DONE_EVENT,
  DRAFT_EVENT,
  FROZEN_EVENT,
  MISSING_KM_EVENT,
  PARTIAL_EVENT,
  PENDING_EVENT,
  RESPONDER_VIEWER,
  sampleStampFor,
} from '../../stories/fixtures/events'

const insideList: Decorator = (Story) => (
  <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxWidth: 560 }}>
    <Story />
  </ul>
)

const meta = {
  title: 'Features/Events/EventCard',
  component: EventCard,
  decorators: [insideList],
  args: {
    event: DONE_EVENT,
    stamp: sampleStampFor(DONE_EVENT),
    onOpen: () => undefined,
  },
} satisfies Meta<typeof EventCard>

export default meta
type Story = StoryObj<typeof meta>

export const Done: Story = {}

export const Pending: Story = {
  args: { event: PENDING_EVENT, stamp: sampleStampFor(PENDING_EVENT) },
}

export const Partial: Story = {
  args: {
    event: PARTIAL_EVENT,
    stamp: sampleStampFor(PARTIAL_EVENT),
    stampTip: 'חסרים: שעת סיום. ממתינים: אבי לוי',
  },
}

export const MissingKm: Story = {
  args: { event: MISSING_KM_EVENT, stamp: sampleStampFor(MISSING_KM_EVENT) },
}

export const Draft: Story = {
  args: { event: DRAFT_EVENT, stamp: sampleStampFor(DRAFT_EVENT) },
}

export const Frozen: Story = {
  args: { event: FROZEN_EVENT, stamp: sampleStampFor(FROZEN_EVENT), viewer: ADMIN_VIEWER },
}

export const FrozenForResponder: Story = {
  args: {
    event: FROZEN_EVENT,
    stamp: sampleStampFor(FROZEN_EVENT),
    viewer: RESPONDER_VIEWER,
  },
}

export const Cancelled: Story = {
  args: { event: CANCELLED_EVENT, stamp: sampleStampFor(CANCELLED_EVENT) },
}

export const WithAttachment: Story = {
  args: { event: ATTACHMENT_EVENT, stamp: sampleStampFor(ATTACHMENT_EVENT) },
}

export const IncompleteFields: Story = {
  args: {
    event: PARTIAL_EVENT,
    stamp: sampleStampFor(PARTIAL_EVENT),
    incompleteFields: ['שעת סיום', 'ק״מ'],
  },
}

export const FoundBySearch: Story = {
  args: { foundBy: 'מספר אירוע' },
}

export const InboxWithFillButton: Story = {
  args: {
    event: PENDING_EVENT,
    stamp: sampleStampFor(PENDING_EVENT),
    mode: 'inbox',
    onFill: () => undefined,
    fillLabel: 'השלמת התיעוד שלי',
  },
}

export const InboxOverdue: Story = {
  args: {
    event: PENDING_EVENT,
    stamp: sampleStampFor(PENDING_EVENT),
    mode: 'inbox',
    overdue: true,
    onFill: () => undefined,
    fillLabel: 'השלמת התיעוד שלי',
  },
}

export const AwaitingLeadKm: Story = {
  args: { leadKmNote: 'ממתין לק״מ מראש המשמרת' },
}
