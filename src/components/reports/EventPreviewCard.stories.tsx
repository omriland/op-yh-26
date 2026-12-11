import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventPreviewCard } from './EventPreviewCard'
import { ADMIN_VIEWER } from '../../stories/fixtures/events'
import {
  SAMPLE_PREVIEW_EVENT,
  SAMPLE_PREVIEW_EVENT_NO_RESPONDERS,
} from '../../stories/fixtures/reports'

const meta = {
  title: 'Features/Reports/EventPreviewCard',
  component: EventPreviewCard,
  args: {
    id: 'story-event-preview',
    entry: { status: 'ready', detail: SAMPLE_PREVIEW_EVENT },
    viewer: ADMIN_VIEWER,
    // The real card floats next to a table row (position: fixed); here it sits in the page.
    style: { position: 'static' },
    onPointerEnter: () => undefined,
    onPointerLeave: () => undefined,
  },
} satisfies Meta<typeof EventPreviewCard>

export default meta
type Story = StoryObj<typeof meta>

export const Ready: Story = {}

export const WithoutResponders: Story = {
  args: { entry: { status: 'ready', detail: SAMPLE_PREVIEW_EVENT_NO_RESPONDERS } },
}

export const Loading: Story = { args: { entry: { status: 'loading' } } }

export const LoadFailed: Story = { args: { entry: { status: 'error' } } }

export const EventMissing: Story = { args: { entry: { status: 'missing' } } }
