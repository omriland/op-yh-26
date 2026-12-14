import type { Meta, StoryObj } from '@storybook/react-vite'
import { odometerEndValue } from './OdometerEndValue'

type OdometerEndValueProps = { start: number | null; end: number | null }

// The component file exports a function that returns a value, not a React component.
function OdometerEndValueDemo({ start, end }: OdometerEndValueProps) {
  return <p className="t-body">{odometerEndValue(start, end) ?? '—'}</p>
}

const meta = {
  title: 'Features/Events/OdometerEndValue',
  component: OdometerEndValueDemo,
  args: { start: 120400, end: 120406 },
} satisfies Meta<typeof OdometerEndValueDemo>

export default meta
type Story = StoryObj<typeof meta>

export const EndWithTrip: Story = {}
export const EndOnly: Story = { args: { start: null, end: 120406 } }
export const NoReadings: Story = { args: { start: null, end: null } }
