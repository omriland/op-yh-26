import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { FilterChips } from './FilterChips'

const options = [
  { value: 'all', label: 'הכול' },
  { value: 'open', label: 'פתוחים' },
  { value: 'full', label: 'מלאים' },
  { value: 'past', label: 'עברו' },
]

const meta = {
  title: 'Primitives/FilterChips',
  component: FilterChips<string>,
  args: { label: 'סינון אירועים', options, value: 'all', onChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <FilterChips {...args} value={value} onChange={setValue} />
  },
} satisfies Meta<typeof FilterChips<string>>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const SecondSelected: Story = { args: { value: 'open' } }
export const WithTooltips: Story = {
  args: {
    options: [
      { value: 'all', label: 'הכול' },
      { value: 'open', label: 'פתוחים', tip: 'אירועים שעדיין חסרים בהם מתנדבים' },
      { value: 'full', label: 'מלאים', tip: 'אירועים שכל המשמרות בהם מאוישות' },
    ],
  },
}
