import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventAttachmentMark } from './EventAttachmentMark'

const meta = {
  title: 'Features/Events/EventAttachmentMark',
  component: EventAttachmentMark,
} satisfies Meta<typeof EventAttachmentMark>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
