import type { Meta, StoryObj } from '@storybook/react-vite'
import { AndroidInstallMark } from './AndroidInstallMark'

const meta = {
  title: 'Features/Admin/AndroidInstallMark',
  component: AndroidInstallMark,
  parameters: { auth: { role: 'super_admin' } },
} satisfies Meta<typeof AndroidInstallMark>

export default meta
type Story = StoryObj<typeof meta>

export const WithTip: Story = {
  args: { tip: 'התחבר לאחרונה מאפליקציית אנדרואיד' },
}

// Without a tip the mark renders nothing: the user never signed in on the app.
export const NoTipRendersNothing: Story = { args: { tip: '' } }
