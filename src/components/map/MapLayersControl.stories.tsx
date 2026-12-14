import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { defaultOpsMapLayers, type OpsMapLayers } from '../../lib/policeStations'
import { MapLayersControl } from './MapLayersControl'

const meta = {
  title: 'Features/Map/MapLayersControl',
  component: MapLayersControl,
  args: { layers: defaultOpsMapLayers(), onChange: () => {} },
  render: function Render(args) {
    const [layers, setLayers] = useState<OpsMapLayers>(args.layers)
    return (
      <div style={{ position: 'relative', minHeight: 160 }}>
        <MapLayersControl layers={layers} onChange={setLayers} />
      </div>
    )
  },
} satisfies Meta<typeof MapLayersControl>

export default meta
type Story = StoryObj<typeof meta>

/** Click the layers button to open the menu. */
export const Default: Story = {}
export const AllLayersOn: Story = { args: { layers: { policeStations: true, milePosts: true } } }
export const AllLayersOff: Story = { args: { layers: { policeStations: false, milePosts: false } } }
