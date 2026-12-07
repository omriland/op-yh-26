import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventShiftLeadsFields } from './EventShiftLeadsFields'
import type { SecondaryLead } from '../../lib/eventShiftLeads'
import {
  SAMPLE_SECONDARY_LEADS,
  SAMPLE_SHIFT_LEAD_USERS,
} from '../../stories/fixtures/eventForms'

const [DANA] = SAMPLE_SHIFT_LEAD_USERS

type DemoProps = {
  roles: readonly string[]
  eventExists: boolean
  secondaryAddButton?: boolean
  initialSecondaries: SecondaryLead[]
}

function EventShiftLeadsFieldsDemo({ roles, eventExists, secondaryAddButton, initialSecondaries }: DemoProps) {
  const [shiftLeadId, setShiftLeadId] = useState(DANA.id)
  const [shiftLead, setShiftLead] = useState({ full_name: DANA.full_name, callsign: DANA.callsign })
  const [secondaries, setSecondaries] = useState(initialSecondaries)
  return (
    <div style={{ maxWidth: 640 }}>
      <EventShiftLeadsFields
        roles={roles}
        viewerId={DANA.id}
        eventExists={eventExists}
        shiftLeadId={shiftLeadId}
        shiftLead={shiftLead}
        secondaryLeads={secondaries}
        shiftLeadUsers={SAMPLE_SHIFT_LEAD_USERS}
        secondaryAddButton={secondaryAddButton}
        onChange={(next) => {
          setShiftLeadId(next.shift_lead_id)
          setShiftLead(next.shift_lead)
          setSecondaries(next.secondary_leads)
        }}
      />
    </div>
  )
}

const meta = {
  title: 'Features/Events/EventShiftLeadsFields',
  component: EventShiftLeadsFieldsDemo,
  args: {
    roles: ['admin'],
    eventExists: true,
    initialSecondaries: [],
  },
  parameters: {
    docs: {
      description: {
        component:
          'בחירת ראש משמרת ומשני משמרת. בחרו מהרשימה כדי לעדכן את הערך. ' +
          'התפקיד נקבע בארגומנט roles (admin, shift_lead, responder). ' +
          'אין מצב שלא ניתן להציג בלי שינוי קוד.',
      },
    },
  },
} satisfies Meta<typeof EventShiftLeadsFieldsDemo>

export default meta
type Story = StoryObj<typeof meta>

export const AdminCanChangeMain: Story = {}

export const WithSecondaryLeads: Story = { args: { initialSecondaries: SAMPLE_SECONDARY_LEADS } }

export const ShiftLeadNewEvent: Story = {
  args: { roles: ['shift_lead'], eventExists: false },
}

export const ShiftLeadMainLocked: Story = {
  args: { roles: ['shift_lead'], eventExists: true, initialSecondaries: SAMPLE_SECONDARY_LEADS },
}

export const MobileAddButton: Story = {
  args: { roles: ['shift_lead'], eventExists: false, secondaryAddButton: true },
  parameters: { viewport: { defaultViewport: 'mobile' } },
}

export const ResponderReadOnly: Story = {
  args: { roles: ['responder'], initialSecondaries: SAMPLE_SECONDARY_LEADS },
}
