import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { OtpGate } from './OtpGate'

/**
 * Sending and verifying a code call an edge function, which the offline mock
 * answers with an error. The gate therefore shows its error state after a send.
 */
const meta = {
  title: 'Features/Otp/OtpGate',
  component: OtpGate,
  args: {
    purpose: 'login_device',
    maskedPhone: '050-***-1234',
    autoSend: false,
    onVerified: fn(),
  },
} satisfies Meta<typeof OtpGate>

export default meta
type Story = StoryObj<typeof meta>

export const LoginDevice: Story = {}

export const UsersPageWithCancel: Story = {
  args: { purpose: 'users_page', onCancel: fn(), cancelLabel: 'חזרה' },
}

export const WithoutPhone: Story = { args: { maskedPhone: null } }

/** Sends on mount, and the mock rejects it, so the error line shows. */
export const AutoSendFails: Story = { args: { autoSend: true } }
