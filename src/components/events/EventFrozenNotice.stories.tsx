import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventFrozenNotice } from './EventFrozenNotice'
import {
  ADMIN_VIEWER,
  DONE_EVENT,
  FROZEN_DUPLICATE_EVENT,
  FROZEN_EVENT,
  RESPONDER_VIEWER,
} from '../../stories/fixtures/events'

const meta = {
  title: 'Features/Events/EventFrozenNotice',
  component: EventFrozenNotice,
  args: { event: FROZEN_EVENT, viewer: ADMIN_VIEWER },
} satisfies Meta<typeof EventFrozenNotice>

export default meta
type Story = StoryObj<typeof meta>

export const OverSixtyKm: Story = {}
export const SuspiciousDuplicate: Story = { args: { event: FROZEN_DUPLICATE_EVENT } }
export const OwnFrozenReportForResponder: Story = { args: { viewer: RESPONDER_VIEWER } }
export const ResponderRowSeenByAdmin: Story = {
  args: { event: null, participation: FROZEN_EVENT.responders[0] },
}
export const NotFrozenShowsNothing: Story = { args: { event: DONE_EVENT } }
