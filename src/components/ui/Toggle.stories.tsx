import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Toggle } from './Toggle'

const meta = {
  title: 'Primitives/Toggle',
  component: Toggle,
  args: { label: 'שליחת התראות למתנדבים', checked: false, onChange: () => {} },
  argTypes: { checked: { control: 'boolean' }, disabled: { control: 'boolean' } },
  render: function Render(args) {
    const [checked, setChecked] = useState(args.checked)
    return <Toggle {...args} checked={checked} onChange={setChecked} />
  },
} satisfies Meta<typeof Toggle>

export default meta
type Story = StoryObj<typeof meta>

export const Off: Story = {}
export const On: Story = { args: { checked: true } }
export const DisabledOff: Story = { args: { disabled: true } }
export const DisabledOn: Story = { args: { disabled: true, checked: true } }
