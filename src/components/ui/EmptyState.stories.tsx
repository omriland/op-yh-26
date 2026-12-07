import type { Meta, StoryObj } from '@storybook/react-vite'
import { CalendarX } from 'lucide-react'
import { Button } from './Button'
import { EmptyState } from './EmptyState'

const meta = {
  title: 'Primitives/EmptyState',
  component: EmptyState,
  args: {
    icon: <CalendarX size={40} strokeWidth={1.5} aria-hidden="true" />,
    title: 'אין אירועים להצגה',
  },
} satisfies Meta<typeof EmptyState>

export default meta
type Story = StoryObj<typeof meta>

export const TitleOnly: Story = {}
export const WithCaption: Story = { args: { caption: 'נסו לשנות את הסינון או את טווח התאריכים' } }
export const WithAction: Story = {
  args: {
    caption: 'עדיין לא נפתח אירוע היום',
    action: <Button>אירוע חדש</Button>,
  },
}
