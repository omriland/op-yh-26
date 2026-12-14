import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { sampleCardNumbers } from '../../stories/fixtures/admin'
import { CardNumbersField } from './CardNumbersField'

const meta = {
  title: 'Features/Admin/CardNumbersField',
  component: CardNumbersField,
  parameters: { auth: { role: 'admin' } },
  args: { cards: 3, value: sampleCardNumbers, onChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div style={{ maxWidth: 360 }}>
        <CardNumbersField {...args} value={value} onChange={setValue} />
      </div>
    )
  },
} satisfies Meta<typeof CardNumbersField>

export default meta
type Story = StoryObj<typeof meta>

/** Two of three numbers entered: the counter is red until the count matches. */
export const CountMismatch: Story = {}
export const CountMatches: Story = { args: { cards: 2 } }
export const Empty: Story = { args: { value: '' } }
export const NoCardsForRow: Story = { args: { cards: 0, value: '' } }
export const Disabled: Story = { args: { disabled: true } }
export const CompactTableCell: Story = { args: { compact: true } }
