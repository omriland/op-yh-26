import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventCardSkeleton, EventListSkeleton, EventRowsSkeleton, Skeleton } from './Skeleton'

const meta = {
  title: 'Primitives/Skeleton',
  component: Skeleton,
  args: { height: 24 },
} satisfies Meta<typeof Skeleton>

export default meta
type Story = StoryObj<typeof meta>

export const Block: Story = {}
export const NarrowBlock: Story = { args: { height: 20, width: '40%' } }
export const EventCard: Story = { render: () => <EventCardSkeleton /> }
export const EventRows: Story = { render: () => <EventRowsSkeleton rows={5} /> }
export const EventList: Story = { render: () => <EventListSkeleton count={3} /> }
