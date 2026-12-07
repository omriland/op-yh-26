import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { JointEventLedgerRow } from './JointEventLedgerRow'
import { Ledger } from '../ui/Ledger'
import { supabase } from '../../lib/supabase'
import { JOINT_MANUAL_EVENT } from '../../stories/fixtures/events'

type PartnerRow = { partner_id: string; partner_origin: 'manual' | 'shift'; partner_shift_id: string | null }

const SHIFT_PARTNER: PartnerRow = {
  partner_id: 'event-joint-shift',
  partner_origin: 'shift',
  partner_shift_id: 'shift-joint',
}
const MANUAL_PARTNER: PartnerRow = {
  partner_id: 'event-joint-manual',
  partner_origin: 'manual',
  partner_shift_id: null,
}

/** The offline mock answers every call with no rows, so this story hands it a partner. */
function answerPartnerLookupWith(rows: PartnerRow[]) {
  const originalRpc = supabase.rpc
  Object.assign(supabase, { rpc: () => Promise.resolve({ data: rows, error: null }) })
  return () => {
    Object.assign(supabase, { rpc: originalRpc })
  }
}

const insideLedger: Decorator = (Story) => (
  <Ledger>
    <Story />
  </Ledger>
)

const meta = {
  title: 'Features/Events/JointEventLedgerRow',
  component: JointEventLedgerRow,
  decorators: [insideLedger],
  parameters: { auth: { role: 'admin' } },
  args: { eventId: JOINT_MANUAL_EVENT.id, policeEventId: JOINT_MANUAL_EVENT.police_event_id },
} satisfies Meta<typeof JointEventLedgerRow>

export default meta
type Story = StoryObj<typeof meta>

export const PartnerIsShiftReport: Story = {
  beforeEach: () => answerPartnerLookupWith([SHIFT_PARTNER]),
}

export const PartnerIsVolunteerEvent: Story = {
  args: { eventId: 'event-joint-shift' },
  beforeEach: () => answerPartnerLookupWith([MANUAL_PARTNER]),
}

export const SeenByResponder: Story = {
  parameters: { auth: { role: 'responder' } },
  beforeEach: () => answerPartnerLookupWith([SHIFT_PARTNER]),
}

export const NoPartnerShowsNothing: Story = {}

export const NoEventNumberShowsNothing: Story = { args: { policeEventId: null } }
