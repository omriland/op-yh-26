import type { Meta, StoryObj } from '@storybook/react-vite'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Button, IconButton } from './Button'

const meta = {
  title: 'Primitives/Button',
  component: Button,
  args: { children: 'שמירה' },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'secondary', 'ghost', 'destructive'] },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Primary: Story = {}
export const Secondary: Story = { args: { variant: 'secondary' } }
export const Ghost: Story = { args: { variant: 'ghost' } }
export const Destructive: Story = { args: { variant: 'destructive', children: 'מחיקה' } }
export const Disabled: Story = { args: { disabled: true } }
export const Loading: Story = { args: { loading: true, loadingLabel: 'שומר…' } }
export const Block: Story = { args: { block: true, children: 'שליחה לכל המתנדבים' } }
export const WithIcon: Story = {
  args: { icon: <Plus size={18} strokeWidth={1.75} aria-hidden="true" />, children: 'אירוע חדש' },
}

export const AllVariants: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <Button variant="primary">ראשי</Button>
      <Button variant="secondary">משני</Button>
      <Button variant="ghost">שקוף</Button>
      <Button variant="destructive">מחיקה</Button>
    </div>
  ),
}

export const IconButtons: Story = {
  render: () => (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <IconButton label="הוספה" variant="primary">
        <Plus size={20} strokeWidth={1.75} />
      </IconButton>
      <IconButton label="הוספה" variant="secondary">
        <Plus size={20} strokeWidth={1.75} />
      </IconButton>
      <IconButton label="הוספה">
        <Plus size={20} strokeWidth={1.75} />
      </IconButton>
      <IconButton label="מחיקה" variant="destructive">
        <Trash2 size={20} strokeWidth={1.75} />
      </IconButton>
      <IconButton label="מחיקה (מושבת)" variant="destructive" disabled>
        <Trash2 size={20} strokeWidth={1.75} />
      </IconButton>
    </div>
  ),
}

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
