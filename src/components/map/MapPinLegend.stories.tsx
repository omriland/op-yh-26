import type { Meta, StoryObj } from '@storybook/react-vite'
import { MapPinLegend } from './MapPinLegend'

const meta = {
  title: 'Features/Map/MapPinLegend',
  component: MapPinLegend,
} satisfies Meta<typeof MapPinLegend>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
