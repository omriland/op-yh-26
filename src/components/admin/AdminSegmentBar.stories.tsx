import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { AdminSegment } from '../../lib/adminSegments'
import { AdminSegmentBar } from './AdminSegmentBar'

const meta = {
  title: 'Features/Admin/AdminSegmentBar',
  component: AdminSegmentBar,
  parameters: { auth: { role: 'admin' } },
  args: { view: 'users', onChange: () => {} },
  render: function Render(args) {
    const [view, setView] = useState<AdminSegment>(args.view)
    return <AdminSegmentBar view={view} onChange={setView} />
  },
} satisfies Meta<typeof AdminSegmentBar>

export default meta
type Story = StoryObj<typeof meta>

export const Users: Story = {}
export const FuelQuarter: Story = { args: { view: 'fuel_quarter' } }
