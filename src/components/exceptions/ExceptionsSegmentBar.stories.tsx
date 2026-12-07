import { useState } from 'react'
import { fn } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { ExceptionsSegmentBar, type ExceptionsSegment } from './ExceptionsSegmentBar'

const meta = {
  title: 'Features/Exceptions/ExceptionsSegmentBar',
  component: ExceptionsSegmentBar,
  args: { segment: 'km', onChange: fn() },
  globals: { theme: 'command' },
} satisfies Meta<typeof ExceptionsSegmentBar>

export default meta
type Story = StoryObj<typeof meta>

export const KmSelected: Story = {}

export const DuplicatesSelected: Story = { args: { segment: 'duplicates' } }

function InteractiveBar() {
  const [segment, setSegment] = useState<ExceptionsSegment>('km')
  return <ExceptionsSegmentBar segment={segment} onChange={setSegment} />
}

export const Interactive: Story = { render: () => <InteractiveBar /> }
