import { userEvent, within } from 'storybook/test'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { DeleteAccountSection } from './DeleteAccountSection'

/**
 * Only the confirmation flow is shown. The delete call goes through the offline
 * Supabase mock, which answers every edge function with an error, so the final
 * step shows a failure message and nothing is deleted or sent over the network.
 */
const meta = {
  title: 'Features/Profile/DeleteAccountSection',
  component: DeleteAccountSection,
  parameters: { auth: { role: 'responder' } },
} satisfies Meta<typeof DeleteAccountSection>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}

export const ExplainStep: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'מחיקת חשבון' }))
  },
}

/** Confirms the deletion: the mock rejects it and the error stays on screen. */
export const ConfirmStepRejectedByMock: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'מחיקת חשבון' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('button', { name: 'המשך' }))
    await userEvent.click(await body.findByRole('button', { name: 'מחיקת החשבון לצמיתות' }))
  },
}
