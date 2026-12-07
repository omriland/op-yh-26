import type { Meta, StoryObj } from '@storybook/react-vite'
import { ImpersonationPickerDialog } from './ImpersonationPickerDialog'
import { withMockTables } from '../../../.storybook/decorators/withMockTables'

const ACTOR_ID = 'story-super_admin'

const SAMPLE_PROFILES = [
  { id: 'story-responder', full_name: 'נועה כהן', callsign: 'אלפא 2', email: 'noa@example.test', active: true },
  { id: 'story-shift-lead', full_name: 'דנה לוי', callsign: 'שלום 5', email: 'dana@example.test', active: true },
  { id: 'story-admin', full_name: 'יוסי מזרחי', callsign: '101', email: 'yossi@example.test', active: true },
  { id: ACTOR_ID, full_name: 'מיכל אברהם', callsign: '100', email: 'michal@example.test', active: true },
]

const SAMPLE_ROLES = [
  { user_id: 'story-responder', role: 'responder' },
  { user_id: 'story-shift-lead', role: 'shift_lead' },
  { user_id: 'story-admin', role: 'admin' },
  { user_id: ACTOR_ID, role: 'super_admin' },
]

const meta = {
  title: 'Features/Shell/ImpersonationPickerDialog',
  component: ImpersonationPickerDialog,
  args: {
    open: true,
    actorUserId: ACTOR_ID,
    onClose: () => undefined,
    onStarted: () => undefined,
  },
  parameters: {
    docs: {
      description: {
        component:
          'The list comes from the offline mock: the acting super admin is left out, as in the app. Confirming calls an edge function through the mock, which refuses, so an error toast shows.',
      },
    },
  },
} satisfies Meta<typeof ImpersonationPickerDialog>

export default meta
type Story = StoryObj<typeof meta>

export const WithUsers: Story = {
  decorators: [withMockTables({ profiles: SAMPLE_PROFILES, user_roles: SAMPLE_ROLES })],
}

/** The mock has no profiles, so the dialog reports that nobody matches. */
export const NoUsers: Story = {}

/** One user is chosen up front, so the search box is hidden. */
export const PresetTarget: Story = {
  args: { presetTargetId: 'story-responder' },
  decorators: [withMockTables({ profiles: SAMPLE_PROFILES, user_roles: SAMPLE_ROLES })],
}

export const Closed: Story = { args: { open: false } }
