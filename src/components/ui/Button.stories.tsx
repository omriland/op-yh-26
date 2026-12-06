import type { Meta, StoryObj } from '@storybook/react-vite'
import { supabase } from '../../lib/supabase'
import { Button } from './Button'

const meta = {
  title: 'Primitives/Button',
  component: Button,
  args: { children: 'שמירה' },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {}
export const Secondary: Story = { args: { variant: 'secondary' } }
export const Ghost: Story = { args: { variant: 'ghost' } }
export const Destructive: Story = { args: { variant: 'destructive', children: 'מחיקה' } }
export const Disabled: Story = { args: { disabled: true } }
export const Loading: Story = { args: { loading: true, loadingLabel: 'שומר…' } }

// Proves the offline mock: the click reads through the mocked client, never the network.
export const CallsMockedSupabase: Story = {
  args: { children: 'טעינה ממסד נתונים מדומה' },
  render: (args) => (
    <Button
      {...args}
      onClick={async () => {
        const { data } = await supabase.from('events').select('*')
        console.info('mocked supabase rows:', data)
      }}
    />
  ),
}
