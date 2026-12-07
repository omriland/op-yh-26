import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import {
  CURRENT_SHIFT,
  CURRENT_SHIFT_FINISHING_NOW,
  CURRENT_SHIFT_NOW,
} from '../../stories/fixtures/shifts'
import { OnShiftBar } from './OnShiftBar'

const meta = {
  title: 'Features/Shifts/OnShiftBar',
  component: OnShiftBar,
  args: { shift: CURRENT_SHIFT, phase: 'active', now: CURRENT_SHIFT_NOW, onOpenShift: fn() },
} satisfies Meta<typeof OnShiftBar>

export default meta
type Story = StoryObj<typeof meta>

export const Active: Story = {}

export const Finishing: Story = {
  args: { phase: 'finishing', now: CURRENT_SHIFT_FINISHING_NOW },
}
