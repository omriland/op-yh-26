import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { MineLoggedEventRow } from './MineLoggedEventRow'
import {
  CANCELLED_EVENT,
  DONE_EVENT,
  FROZEN_EVENT,
  JOINT_SHIFT_EVENT,
  PARTIAL_EVENT,
  RESPONDER_VIEWER,
  sampleStampFor,
} from '../../stories/fixtures/events'

const insideList: Decorator = (Story) => (
  <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxWidth: 560 }}>
    <Story />
  </ul>
)

const meta = {
  title: 'Features/Events/MineLoggedEventRow',
  component: MineLoggedEventRow,
  decorators: [insideList],
  args: { event: DONE_EVENT, stamp: sampleStampFor(DONE_EVENT), onOpen: () => undefined },
} satisfies Meta<typeof MineLoggedEventRow>

export default meta
type Story = StoryObj<typeof meta>

export const Done: Story = {}
export const Partial: Story = {
  args: {
    event: PARTIAL_EVENT,
    stamp: sampleStampFor(PARTIAL_EVENT),
    stampTip: 'חסרים: שעת סיום',
  },
}
export const AwaitingLeadKm: Story = {
  args: { stamp: { label: 'סיימת לתעד', tone: 'done' }, leadKmNote: 'ממתין לק״מ מראש המשמרת' },
}
export const Frozen: Story = {
  args: {
    event: FROZEN_EVENT,
    stamp: sampleStampFor(FROZEN_EVENT),
    viewer: RESPONDER_VIEWER,
  },
}
export const Cancelled: Story = {
  args: { event: CANCELLED_EVENT, stamp: sampleStampFor(CANCELLED_EVENT) },
}
export const ShiftReport: Story = {
  args: { event: JOINT_SHIFT_EVENT, stamp: sampleStampFor(JOINT_SHIFT_EVENT) },
}
