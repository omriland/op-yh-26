import type { Meta, StoryObj } from '@storybook/react-vite'
import { OWN_KM_EMPTY, OWN_KM_READY } from '../stories/fixtures/shifts'
import { ProfileKmBreakdown } from './ProfileKmBreakdown'

const meta = {
  title: 'Features/Profile/ProfileKmBreakdown',
  component: ProfileKmBreakdown,
  args: { state: OWN_KM_READY },
} satisfies Meta<typeof ProfileKmBreakdown>

export default meta
type Story = StoryObj<typeof meta>

export const Ready: Story = {}

export const Loading: Story = { args: { state: { status: 'loading' } } }

export const Empty: Story = { args: { state: OWN_KM_EMPTY } }

export const LoadFailed: Story = { args: { state: { status: 'error' } } }
