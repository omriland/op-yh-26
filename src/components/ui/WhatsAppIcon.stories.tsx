import type { Meta, StoryObj } from '@storybook/react-vite'
import { WhatsAppIcon } from './WhatsAppIcon'

const meta = {
  title: 'Primitives/WhatsAppIcon',
  component: WhatsAppIcon,
} satisfies Meta<typeof WhatsAppIcon>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Large: Story = { args: { size: 48 } }
