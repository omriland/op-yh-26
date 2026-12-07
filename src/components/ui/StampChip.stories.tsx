import type { Meta, StoryObj } from '@storybook/react-vite'
import type { StampDescriptor, StampTone } from '../../lib/status'
import { StampChip } from './StampChip'

const meta = {
  title: 'Primitives/StampChip',
  component: StampChip,
  args: { label: 'הושלם', tone: 'done' },
} satisfies Meta<typeof StampChip>

export default meta
type Story = StoryObj<typeof meta>

/** One sample per tone defined in `StampTone`, labelled with the canonical Hebrew status vocabulary. */
const TONE_SAMPLES: Record<StampTone, StampDescriptor> = {
  done: { label: 'הושלם', tone: 'done' },
  partial: { label: 'תועד חלקית', tone: 'partial' },
  pending: { label: 'ממתין למתנדב', tone: 'pending' },
  draft: { label: 'אירוע בהזנה', tone: 'draft' },
  alert: { label: 'חסר ק״מ', tone: 'alert' },
}

export const Default: Story = {}

export const AllTones: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
      {Object.values(TONE_SAMPLES).map((stamp) => (
        <StampChip key={stamp.tone} {...stamp} />
      ))}
    </div>
  ),
}

export const Header: Story = { args: { header: true, label: 'תועד חלקית', tone: 'partial' } }

/** The press animation replays whenever the story remounts (change theme or reload the canvas). */
export const Press: Story = { args: { press: true } }
