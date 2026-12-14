import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { FuelRefundSegmentBar, type FuelRefundSegment } from './FuelRefundSegmentBar'

const meta = {
  title: 'Features/Admin/FuelRefundSegmentBar',
  component: FuelRefundSegmentBar,
  parameters: { auth: { role: 'admin' } },
  args: { segment: 'summary', onChange: () => {} },
  render: function Render(args) {
    const [segment, setSegment] = useState<FuelRefundSegment>(args.segment)
    return <FuelRefundSegmentBar segment={segment} onChange={setSegment} />
  },
} satisfies Meta<typeof FuelRefundSegmentBar>

export default meta
type Story = StoryObj<typeof meta>

export const Summary: Story = {}
export const Detail: Story = { args: { segment: 'detail' } }
