import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { PointerContextMenu } from './PointerContextMenu'

const noop = () => undefined

type Pointer = { x: number; y: number }

/** Right-click (or long press) anywhere in the box to open the menu at the pointer. */
function PointerContextMenuDemo() {
  const [pointer, setPointer] = useState<Pointer | null>(null)
  return (
    <>
      <div
        className="card"
        style={{ padding: 'var(--space-6)', minHeight: 200 }}
        onContextMenu={(event) => {
          event.preventDefault()
          setPointer({ x: event.clientX, y: event.clientY })
        }}
      >
        לחצו כאן לחיצה ימנית לפתיחת התפריט
      </div>
      <PointerContextMenu
        open={pointer !== null}
        pointer={pointer}
        onClose={() => setPointer(null)}
        items={[
          { label: 'פתיחת אירוע', onSelect: noop },
          { label: 'העתקת קישור', onSelect: noop },
          { label: 'מחיקה', onSelect: noop, danger: true },
        ]}
      />
    </>
  )
}

const meta = {
  title: 'Primitives/PointerContextMenu',
  component: PointerContextMenuDemo,
} satisfies Meta<typeof PointerContextMenuDemo>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
