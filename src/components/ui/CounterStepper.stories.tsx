import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { CounterStepper } from './CounterStepper'

const meta = {
  title: 'Primitives/CounterStepper',
  component: CounterStepper,
  args: { label: 'מספר מתנדבים', value: 3, min: 0, max: 10 },
  argTypes: {
    value: { control: { type: 'number' } },
    min: { control: { type: 'number' } },
    max: { control: { type: 'number' } },
    disabled: { control: 'boolean' },
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <CounterStepper {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof CounterStepper>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Zero: Story = { args: { value: 0 } }
export const AtMinimum: Story = { args: { value: 0, min: 0 } }
export const AtMaximum: Story = { args: { value: 10, max: 10 } }
export const Disabled: Story = { args: { disabled: true } }
