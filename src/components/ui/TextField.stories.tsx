import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { PasswordField, TextField } from './TextField'

const meta = {
  title: 'Primitives/TextField',
  component: TextField,
  args: { label: 'שם האירוע', placeholder: 'לדוגמה: מרוץ הכרמל' },
  argTypes: {
    required: { control: 'boolean' },
    disabled: { control: 'boolean' },
    readOnly: { control: 'boolean' },
    numeric: { control: 'boolean' },
    isolate: { control: 'boolean' },
  },
  render: function Render(args) {
    const [value, setValue] = useState(String(args.value ?? ''))
    return <TextField {...args} value={value} onChange={(event) => setValue(event.target.value)} />
  },
} satisfies Meta<typeof TextField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { args: { value: 'מרוץ הכרמל' } }
export const WithHint: Story = { args: { hint: 'השם מופיע ברשימת האירועים', value: 'מרוץ הכרמל' } }
export const EmptyRequired: Story = { args: { required: true, value: '' } }
export const ErrorWithFix: Story = {
  args: { required: true, value: 'א', error: 'השם קצר מדי. יש להזין לפחות שתי אותיות.' },
}
export const Disabled: Story = { args: { disabled: true, value: 'מרוץ הכרמל' } }
export const ReadOnly: Story = { args: { readOnly: true, value: 'מרוץ הכרמל' } }
export const Focused: Story = {
  args: { value: 'מרוץ הכרמל' },
  play: async ({ canvasElement }) => {
    canvasElement.querySelector('input')?.focus()
  },
}
export const PlateNumber: Story = {
  args: { label: 'מספר רכב', isolate: true, numeric: true, value: '12-345-67', placeholder: '00-000-00' },
}
export const Odometer: Story = {
  args: { label: 'קילומטראז׳', numeric: true, inputMode: 'numeric', value: '184520', hint: 'מספר שלם, בק״מ' },
}
export const Phone: Story = {
  args: { label: 'טלפון', isolate: true, type: 'tel', value: '050-1234567' },
}

export const Password: Story = {
  render: () => <PasswordField label="סיסמה" defaultValue="secret123" />,
}
