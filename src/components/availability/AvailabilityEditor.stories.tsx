import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { AvailabilityEditor } from './AvailabilityEditor'

const meta = {
  title: 'Features/Availability/AvailabilityEditor',
  component: AvailabilityEditor,
  args: { initialStatus: 'available', initialAvailableFrom: null, onSave: fn() },
} satisfies Meta<typeof AvailabilityEditor>

export default meta
type Story = StoryObj<typeof meta>

export const Available: Story = {}

export const UnavailableWithReturnDate: Story = {
  args: { initialStatus: 'unavailable', initialAvailableFrom: '2099-01-15' },
}

export const Disabled: Story = {
  args: { disabled: true, disabledCaption: 'אין הרשאה לשנות את הזמינות של מתנדב זה' },
}

export const Saving: Story = { args: { saving: true } }
