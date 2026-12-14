import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { TimeField } from './TimeField'

const meta = {
  title: 'Primitives/TimeField',
  component: TimeField,
  args: { label: 'שעת התחלה', value: '08:30', onChange: () => {} },
  argTypes: { required: { control: 'boolean' }, disabled: { control: 'boolean' } },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <TimeField {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof TimeField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const EmptyRequired: Story = { args: { required: true, value: '' } }
export const ErrorWithFix: Story = {
  args: { value: '25:70', error: 'השעה אינה תקינה. יש להזין שעה בין 00:00 ל-23:59.' },
}
export const Disabled: Story = { args: { disabled: true } }
