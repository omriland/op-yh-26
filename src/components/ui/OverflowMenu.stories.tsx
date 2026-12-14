import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { OverflowMenu } from './OverflowMenu'

const noop = () => undefined

function OverflowMenuDemo() {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-start', minHeight: 220 }}>
      <OverflowMenu
        open={open}
        onOpenChange={setOpen}
        items={[
          { label: 'עריכה', onSelect: noop },
          { label: 'שכפול', onSelect: noop },
          { label: 'לא זמין כרגע', onSelect: noop, disabled: true },
          { label: 'מחיקה', onSelect: noop, danger: true },
        ]}
      />
    </div>
  )
}

const meta = {
  title: 'Primitives/OverflowMenu',
  component: OverflowMenuDemo,
} satisfies Meta<typeof OverflowMenuDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
