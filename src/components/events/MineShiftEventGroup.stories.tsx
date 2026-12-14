import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { MineShiftEventGroup } from './MineShiftEventGroup'
import { MineLoggedEventRow } from './MineLoggedEventRow'
import { DONE_EVENT, PARTIAL_EVENT, sampleStampFor } from '../../stories/fixtures/events'

const insideList: Decorator = (Story) => (
  <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxWidth: 560 }}>
    <Story />
  </ul>
)

const meta = {
  title: 'Features/Events/MineShiftEventGroup',
  component: MineShiftEventGroup,
  decorators: [insideList],
  args: {
    title: 'משמרת בוקר',
    caption: '18.11.2026 · סיור מרכז',
    children: [DONE_EVENT, PARTIAL_EVENT].map((event) => (
      <MineLoggedEventRow
        key={event.id}
        event={event}
        stamp={sampleStampFor(event)}
        onOpen={() => undefined}
      />
    )),
  },
} satisfies Meta<typeof MineShiftEventGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Collapsed: Story = {}
export const Expanded: Story = { args: { defaultOpen: true } }
