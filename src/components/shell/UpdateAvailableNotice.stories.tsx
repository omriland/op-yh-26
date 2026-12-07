import type { Meta, StoryObj } from '@storybook/react-vite'
import { UpdateAvailableNotice } from './UpdateAvailableNotice'
import { withNewVersionAvailable } from '../../../.storybook/decorators/withNewVersionAvailable'

const meta = {
  title: 'Features/Shell/UpdateAvailableNotice',
  component: UpdateAvailableNotice,
  parameters: {
    docs: {
      description: {
        component:
          'The notice appears when the app finds a newer version. The story answers the version check with a made-up newer version. "רענון" reloads the Storybook page.',
      },
    },
  },
} satisfies Meta<typeof UpdateAvailableNotice>

export default meta
type Story = StoryObj<typeof meta>

export const NewVersionAvailable: Story = { decorators: [withNewVersionAvailable] }

/** With no newer version the component renders nothing. */
export const UpToDate: Story = {}
