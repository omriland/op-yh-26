import type { Meta, StoryObj } from '@storybook/react-vite'
import { TreatedPlateStack } from './TreatedPlateStack'
import { SAMPLE_TREATED_PLATES } from '../../stories/fixtures/events'

const meta = {
  title: 'Features/Events/TreatedPlateStack',
  component: TreatedPlateStack,
  args: { plates: SAMPLE_TREATED_PLATES },
} satisfies Meta<typeof TreatedPlateStack>

export default meta
type Story = StoryObj<typeof meta>

/** Desktop shows one line per plate, mobile shows a card. Switch the viewport to compare. */
export const Desktop: Story = { globals: { viewport: { value: 'desktop' } } }
export const Mobile: Story = { globals: { viewport: { value: 'mobile' } } }
export const SinglePlate: Story = { args: { plates: SAMPLE_TREATED_PLATES.slice(0, 1) } }
export const NoPlatesShowsNothing: Story = { args: { plates: [] } }
