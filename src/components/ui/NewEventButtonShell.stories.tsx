import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'
import { NewEventButtonShell } from './NewEventButtonShell'

const meta = {
  title: 'Primitives/NewEventButtonShell',
  component: NewEventButtonShell,
  args: { children: null },
} satisfies Meta<typeof NewEventButtonShell>

export default meta
type Story = StoryObj<typeof meta>

/** Hover or focus the button to see the traveling highlight. */
export const Default: Story = {
  render: (args) => (
    <NewEventButtonShell {...args}>
      <Button>אירוע חדש</Button>
    </NewEventButtonShell>
  ),
}

export const Block: Story = {
  render: (args) => (
    <NewEventButtonShell {...args} block>
      <Button block>אירוע חדש</Button>
    </NewEventButtonShell>
  ),
}
