import type { Meta, StoryObj } from '@storybook/react-vite'
import { SnykBadge } from './SnykBadge'

const meta = {
  title: 'Features/Shell/SnykBadge',
  component: SnykBadge,
  args: {
    onOpenPrivacy: () => undefined,
    onHome: () => undefined,
  },
  parameters: {
    docs: {
      description: {
        component:
          'The page footer. The Android download link shows when a handler is passed, except on iPhone and iPad browsers, where the footer never offers it.',
      },
    },
  },
} satisfies Meta<typeof SnykBadge>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithAndroidDownload: Story = { args: { onOpenAndroid: () => undefined } }

export const WithoutHomeLink: Story = { args: { onHome: undefined } }
