import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { TextAreaField } from './TextAreaField'

const meta = {
  title: 'Primitives/TextAreaField',
  component: TextAreaField,
  args: { label: 'הערות לאירוע', rows: 4, placeholder: 'מידע שימושי למתנדבים' },
  argTypes: {
    required: { control: 'boolean' },
    disabled: { control: 'boolean' },
    readOnly: { control: 'boolean' },
  },
  render: function Render(args) {
    const [value, setValue] = useState(String(args.value ?? ''))
    return (
      <TextAreaField {...args} value={value} onChange={(event) => setValue(event.target.value)} />
    )
  },
} satisfies Meta<typeof TextAreaField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { args: { value: 'יש להגיע חצי שעה לפני תחילת המשמרת.' } }
export const WithHint: Story = { args: { hint: 'ההערות גלויות לכל המתנדבים', value: '' } }
export const EmptyRequired: Story = { args: { required: true, value: '' } }
export const WithCounter: Story = {
  args: { value: 'קצר', counter: { text: '4 מתוך 20 תווים לפחות', met: false } },
}
export const CounterMet: Story = {
  args: {
    value: 'יש להגיע חצי שעה לפני תחילת המשמרת.',
    counter: { text: '36 מתוך 20 תווים לפחות', met: true },
  },
}
export const ErrorWithFix: Story = {
  args: { required: true, value: 'קצר', error: 'ההערה קצרה מדי. יש לכתוב לפחות 20 תווים.' },
}
export const Disabled: Story = { args: { disabled: true, value: 'לא ניתן לערוך כרגע.' } }
export const ReadOnly: Story = { args: { readOnly: true, value: 'הטקסט לקריאה בלבד.' } }
