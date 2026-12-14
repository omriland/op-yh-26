import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { MineInboxTabs, type MineInboxTab } from './MineInboxTabs'

function InteractiveTabs({ pendingCount, loggedCount }: { pendingCount: number; loggedCount?: number | null }) {
  const [tab, setTab] = useState<MineInboxTab>('pending')
  return (
    <MineInboxTabs tab={tab} pendingCount={pendingCount} loggedCount={loggedCount} onChange={setTab} />
  )
}

const meta = {
  title: 'Features/Events/MineInboxTabs',
  component: MineInboxTabs,
  args: { tab: 'pending', pendingCount: 3, onChange: () => undefined },
} satisfies Meta<typeof MineInboxTabs>

export default meta
type Story = StoryObj<typeof meta>

export const PendingSelected: Story = {}
export const LoggedSelected: Story = { args: { tab: 'logged' } }
export const LoggedCountWhileFiltering: Story = { args: { tab: 'logged', loggedCount: 12 } }
export const NothingPending: Story = { args: { pendingCount: 0 } }
export const Interactive: Story = {
  render: (args) => <InteractiveTabs pendingCount={args.pendingCount} loggedCount={args.loggedCount} />,
}
