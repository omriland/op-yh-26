import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { BoardCardMenu } from './BoardCardMenu'
import { BOARD_ASSIGN_CHOICES, BOARD_MENU_ENTRIES } from '../../stories/fixtures/reports'

const meta = {
  title: 'Features/Feedback/BoardCardMenu',
  component: BoardCardMenu,
  args: {
    open: false,
    onOpenChange: () => undefined,
    label: 'פעולות לכרטיס',
    entries: BOARD_MENU_ENTRIES,
    assignChoices: BOARD_ASSIGN_CHOICES,
    onSelect: () => undefined,
    onAssign: () => undefined,
  },
  // The menu is controlled: keep its open state here so the trigger works.
  render: function Render(args) {
    const [open, setOpen] = useState(args.open)
    return (
      <div style={{ minHeight: 360 }}>
        <BoardCardMenu {...args} open={open} onOpenChange={setOpen} />
      </div>
    )
  },
} satisfies Meta<typeof BoardCardMenu>

export default meta
type Story = StoryObj<typeof meta>

export const Closed: Story = {}

export const Open: Story = { args: { open: true } }

/** Without the assign-to-me row, for a viewer who cannot be assigned. */
export const WithoutAssignToMe: Story = {
  args: {
    open: true,
    entries: BOARD_MENU_ENTRIES.filter((entry) => entry.key !== 'assign_me'),
  },
}
