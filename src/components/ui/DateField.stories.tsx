import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { DateField } from './DateField'

const meta = {
  title: 'Primitives/DateField',
  component: DateField,
  args: { label: 'תאריך האירוע', value: '2026-03-14', onChange: () => {} },
  argTypes: { required: { control: 'boolean' }, disabled: { control: 'boolean' } },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <DateField {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof DateField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const WithHint: Story = { args: { hint: 'פורמט: יום.חודש.שנה' } }
export const EmptyRequired: Story = { args: { required: true, value: '' } }
export const ErrorWithFix: Story = {
  args: { value: '', error: 'יש לבחור תאריך. לא ניתן לשמור אירוע בלי תאריך.' },
}
export const InvalidTypedDate: Story = {
  args: { invalidMessage: 'התאריך אינו קיים. יש להזין יום וחודש תקינים.' },
}
export const WithRange: Story = { args: { min: '2026-03-01', max: '2026-03-31', hint: 'רק במהלך מרץ' } }
export const Disabled: Story = { args: { disabled: true } }
