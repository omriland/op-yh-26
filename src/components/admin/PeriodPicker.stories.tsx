import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { PeriodValue } from '../../lib/periodRange'
import { PeriodPicker } from './PeriodPicker'

const meta = {
  title: 'Features/Admin/PeriodPicker',
  component: PeriodPicker,
  parameters: { auth: { role: 'admin' } },
  args: { value: { mode: 'recent', preset: { unit: 'days', amount: 30 } }, onChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState<PeriodValue>(args.value)
    return <PeriodPicker value={value} onChange={setValue} />
  },
} satisfies Meta<typeof PeriodPicker>

export default meta
type Story = StoryObj<typeof meta>

export const RecentDays: Story = {}
export const DateRange: Story = {
  args: { value: { mode: 'range', from: '2026-03-01', to: '2026-03-31' } },
}
export const WholeYear: Story = { args: { value: { mode: 'year', year: 2026 } } }
export const MonthRange: Story = { args: { value: { mode: 'month', year: 2026, month: 3 } } }
