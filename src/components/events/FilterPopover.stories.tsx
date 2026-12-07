import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { FilterPopover } from './FilterPopover'
import { Button } from '../ui/Button'

const meta = {
  title: 'Features/Events/FilterPopover',
  component: FilterPopover,
  parameters: {
    docs: {
      description: {
        component:
          'תפריט או לוח אחד בסרגל הסינון. מ־768 פיקסלים הוא נפתח מתחת לכפתור; מתחת לכך הוא גיליון תחתון. ' +
          'שני המצבים נבדקים במעבר בין תצוגת הנייד לתצוגת המחשב בסרגל הכלים. ' +
          'המצב "נסגר בלחיצה בחוץ / Escape / Tab החוצה" נבדק ידנית; אין לו סיפור נפרד.',
      },
    },
  },
  args: {
    open: false,
    onClose: () => undefined,
    title: 'סטטוס',
    trigger: null,
    children: null,
  },
} satisfies Meta<typeof FilterPopover>

export default meta
type Story = StoryObj<typeof meta>

const MENU_OPTIONS = ['כל הסטטוסים', 'טיוטה', 'בטיפול', 'חלקי', 'הושלם']

function PopoverDemo({ kind, wide }: { kind: 'dialog' | 'menu'; wide?: boolean }) {
  const [open, setOpen] = useState(true)
  const [chosen, setChosen] = useState(MENU_OPTIONS[0])
  return (
    <div style={{ minHeight: 360 }}>
      <FilterPopover
        open={open}
        onClose={() => setOpen(false)}
        title="סטטוס"
        kind={kind}
        wide={wide}
        trigger={
          <Button variant="secondary" onClick={() => setOpen((value) => !value)}>
            {chosen}
          </Button>
        }
      >
        {MENU_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            role={kind === 'menu' ? 'menuitemradio' : undefined}
            aria-checked={kind === 'menu' ? option === chosen : undefined}
            onClick={() => {
              setChosen(option)
              setOpen(false)
            }}
            style={{ display: 'block', width: '100%', padding: 8, textAlign: 'start' }}
          >
            {option}
          </button>
        ))}
      </FilterPopover>
    </div>
  )
}

/** Menu of single-choice items, open on load. Arrow keys move between items. */
export const MenuDesktop: Story = {
  parameters: { viewport: { defaultViewport: 'desktop' } },
  render: () => <PopoverDemo kind="menu" />,
}

/** A wider panel for fields that hold inputs. */
export const WidePanelDesktop: Story = {
  parameters: { viewport: { defaultViewport: 'desktop' } },
  render: () => <PopoverDemo kind="dialog" wide />,
}

/** Below 768 px the same content opens as the bottom sheet. */
export const SheetPhone: Story = {
  parameters: { viewport: { defaultViewport: 'mobile' } },
  render: () => <PopoverDemo kind="menu" />,
}

/** Closed: only the trigger shows. */
export const Closed: Story = {
  render: () => (
    <FilterPopover
      open={false}
      onClose={() => undefined}
      title="סטטוס"
      trigger={<Button variant="secondary">כל הסטטוסים</Button>}
    >
      <span>תוכן</span>
    </FilterPopover>
  ),
}
