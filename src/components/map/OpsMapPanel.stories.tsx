import type { Meta, StoryObj } from '@storybook/react-vite'
import { OpsMapPanel } from './OpsMapPanel'

const meta = {
  title: 'Features/Map/OpsMapPanel',
  component: OpsMapPanel,
  parameters: {
    auth: { role: 'admin' },
    docs: {
      description: {
        component:
          'Limited in Storybook: the Google Maps key is empty here (it only works on port 5175), so the panel shows its "map unavailable" state and never loads Google Maps. The live map, pins and address search cannot be shown.',
      },
    },
  },
} satisfies Meta<typeof OpsMapPanel>

export default meta
type Story = StoryObj<typeof meta>

export const NoMapsKey: Story = {}
