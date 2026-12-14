import type { Meta, StoryObj } from '@storybook/react-vite'
import { ImpersonationBar } from './ImpersonationBar'
import { withImpersonationStash } from '../../../.storybook/decorators/withShellStashes'

const meta = {
  title: 'Features/Shell/ImpersonationBar',
  component: ImpersonationBar,
  args: { onRestored: () => undefined },
  parameters: {
    docs: {
      description: {
        component:
          'The bar shows only while a super admin views the app as another user. The story plants a fake session note; "חזרה לחשבון שלי" calls the offline mock, which refuses, so an error toast appears.',
      },
    },
  },
} satisfies Meta<typeof ImpersonationBar>

export default meta
type Story = StoryObj<typeof meta>

export const ViewingAsUser: Story = { decorators: [withImpersonationStash] }

/** With no impersonation in progress the component renders nothing. */
export const NotImpersonating: Story = {}
