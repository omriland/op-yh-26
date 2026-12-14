import type { Meta, StoryObj } from '@storybook/react-vite'
import { FuelFrozenEventsMark } from './FuelFrozenEventsMark'

const meta = {
  title: 'Features/Events/FuelFrozenEventsMark',
  component: FuelFrozenEventsMark,
  args: { count: 1 },
} satisfies Meta<typeof FuelFrozenEventsMark>

export default meta
type Story = StoryObj<typeof meta>

export const OneFrozenEvent: Story = {}
export const SeveralFrozenEvents: Story = { args: { count: 3 } }
export const NoneShowsNothing: Story = { args: { count: 0 } }
