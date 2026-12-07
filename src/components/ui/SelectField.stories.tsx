import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { SelectField } from './SelectField'

const roleOptions = [
  { value: 'responder', label: 'מתנדב/ת' },
  { value: 'shift_lead', label: 'אחראי/ת משמרת' },
  { value: 'admin', label: 'מנהל/ת' },
  { value: 'super_admin', label: 'מנהל/ת ראשי/ת', disabled: true },
]

const roadOptions = [
  { value: '1', label: 'כביש 1', description: 'ירושלים – תל אביב' },
  { value: '2', label: 'כביש 2', description: 'כביש החוף' },
  { value: '4', label: 'כביש 4', description: 'דרך הים' },
  { value: '6', label: 'כביש 6', description: 'כביש חוצה ישראל' },
  { value: '20', label: 'כביש 20', description: 'איילון' },
  { value: '90', label: 'כביש 90', description: 'הערבה והבקעה' },
]

const meta = {
  title: 'Primitives/SelectField',
  component: SelectField,
  args: { label: 'תפקיד', options: roleOptions },
  argTypes: {
    required: { control: 'boolean' },
    disabled: { control: 'boolean' },
    searchable: { control: 'boolean' },
    multiple: { control: 'boolean' },
  },
  render: function Render(args) {
    const [value, setValue] = useState(String(args.value ?? ''))
    return <SelectField {...args} value={value} onChange={(event) => setValue(event.target.value)} />
  },
} satisfies Meta<typeof SelectField>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = { args: { value: 'responder' } }
export const Placeholder: Story = { args: { value: '', placeholder: 'בחירת תפקיד' } }
export const EmptyRequired: Story = { args: { required: true, value: '' } }
export const WithHint: Story = { args: { hint: 'התפקיד קובע אילו מסכים יוצגו', value: 'admin' } }
export const ErrorWithFix: Story = {
  args: { required: true, value: '', error: 'יש לבחור תפקיד. אי אפשר להמשיך בלי תפקיד.' },
}
export const Disabled: Story = { args: { disabled: true, value: 'responder' } }

export const RoadSearch: Story = {
  args: {
    label: 'כביש',
    options: roadOptions,
    searchable: true,
    searchPlaceholder: 'חיפוש כביש',
    placeholder: 'בחירת כביש',
    value: '',
  },
}

export const MultiSelect: Story = {
  args: { label: 'כבישים באירוע', options: roadOptions, multiple: true, searchable: true },
  render: function Render(args) {
    const [values, setValues] = useState<string[]>(['1', '4'])
    return <SelectField {...args} values={values} onValuesChange={setValues} />
  },
}

export const MultiSelectSummary: Story = {
  args: { label: 'כבישים באירוע', options: roadOptions, multiple: true, summaryLabel: '3 כבישים נבחרו' },
  render: function Render(args) {
    const [values, setValues] = useState<string[]>(['1', '4', '6'])
    return <SelectField {...args} values={values} onValuesChange={setValues} />
  },
}
