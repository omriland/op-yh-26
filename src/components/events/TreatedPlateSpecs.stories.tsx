import type { Meta, StoryObj } from '@storybook/react-vite'
import { TreatedPlateSpecs } from './TreatedPlateSpecs'

const meta = {
  title: 'Features/Events/TreatedPlateSpecs',
  component: TreatedPlateSpecs,
  args: { model: 'קורולה', color: 'לבן' },
} satisfies Meta<typeof TreatedPlateSpecs>

export default meta
type Story = StoryObj<typeof meta>

export const ModelAndColor: Story = {}
export const ModelOnly: Story = { args: { color: null } }
export const ColorOnly: Story = { args: { model: null } }
export const EmptyShowsNothing: Story = { args: { model: null, color: null } }
