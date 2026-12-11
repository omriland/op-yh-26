import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'
import { useToast } from './Toast'
import type { ToastTone } from '../../lib/toastAlert'

/** The global decorator already wraps every story in `ToastProvider`. */
function ToastButtons() {
  const toast = useToast()
  const kinds: { tone: ToastTone; label: string; message: string }[] = [
    { tone: 'done', label: 'הצלחה', message: 'האירוע נשמר' },
    { tone: 'info', label: 'מידע', message: 'הנתונים יתעדכנו בעוד רגע' },
    { tone: 'warning', label: 'אזהרה', message: 'חסר ק״מ בסיום המשמרת' },
    { tone: 'alert', label: 'שגיאה', message: 'השמירה נכשלה, נסו שוב' },
  ]
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {kinds.map((kind) => (
        <Button key={kind.tone} variant="secondary" onClick={() => toast.show(kind.message, kind.tone)}>
          {kind.label}
        </Button>
      ))}
      <Button
        variant="secondary"
        onClick={() => {
          const handle = toast.showUndo({ message: 'האירוע נמחק', onUndo: () => handle.dismiss() })
        }}
      >
        עם ביטול פעולה
      </Button>
    </div>
  )
}

const meta = {
  title: 'Primitives/Toast',
  component: ToastButtons,
} satisfies Meta<typeof ToastButtons>

export default meta
type Story = StoryObj<typeof meta>

export const FireEachKind: Story = {}
