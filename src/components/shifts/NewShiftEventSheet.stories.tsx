import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { NewShiftEventSheet } from './NewShiftEventSheet'

/** The offline mock returns no event types, so the sheet shows its hint and footer only. */
const meta = {
  title: 'Features/Shifts/NewShiftEventSheet',
  component: NewShiftEventSheet,
  args: { open: true, shiftId: 'shift-open', onClose: fn(), onCreated: fn() },
} satisfies Meta<typeof NewShiftEventSheet>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}

export const Closed: Story = { args: { open: false } }
