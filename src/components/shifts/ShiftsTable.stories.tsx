import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { CLOSED_SHIFT, OPEN_SHIFT, SAMPLE_SHIFTS } from '../../stories/fixtures/shifts'
import { ShiftsTable } from './ShiftsTable'

const meta = {
  title: 'Features/Shifts/ShiftsTable',
  component: ShiftsTable,
  args: { shifts: SAMPLE_SHIFTS, onOpen: fn() },
  parameters: { viewport: { defaultViewport: 'desktop' } },
  globals: { theme: 'command' },
} satisfies Meta<typeof ShiftsTable>

export default meta
type Story = StoryObj<typeof meta>

/** An open shift and a closed shift with readings, grouped by day. */
export const OpenAndClosedShifts: Story = {}

export const OpenShiftOnly: Story = { args: { shifts: [OPEN_SHIFT] } }

export const ClosedShiftOnly: Story = { args: { shifts: [CLOSED_SHIFT] } }

export const Empty: Story = { args: { shifts: [] } }
