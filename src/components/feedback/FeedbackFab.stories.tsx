import type { Meta, StoryObj } from '@storybook/react-vite'
import { FeedbackFab } from './FeedbackFab'

const meta = {
  title: 'Features/Feedback/FeedbackFab',
  component: FeedbackFab,
  args: { pagePath: '/events' },
  parameters: {
    docs: {
      description: {
        component:
          'Nothing is sent from Storybook. The offline Supabase mock has no signed-in user and refuses every write, so pressing send shows the error message and no request leaves the browser.',
      },
    },
  },
} satisfies Meta<typeof FeedbackFab>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithoutPagePath: Story = { args: { pagePath: null } }
