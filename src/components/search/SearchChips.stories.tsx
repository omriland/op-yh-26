import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { sampleSearchChips } from '../../stories/fixtures/admin'
import { SearchChips } from './SearchChips'

const meta = {
  title: 'Features/Search/SearchChips',
  component: SearchChips,
  parameters: { auth: { role: 'admin' } },
  args: { chips: sampleSearchChips },
} satisfies Meta<typeof SearchChips>

export default meta
type Story = StoryObj<typeof meta>

export const ReadOnly: Story = {}

function RemovableChips() {
  const [chips, setChips] = useState(sampleSearchChips)
  return <SearchChips chips={chips} onRemove={(key) => setChips((list) => list.filter((chip) => chip.key !== key))} />
}

export const Removable: Story = { render: () => <RemovableChips /> }
