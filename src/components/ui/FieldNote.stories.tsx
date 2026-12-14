import type { Meta, StoryObj } from '@storybook/react-vite'
import { FieldNote } from './FieldNote'

const meta = {
  title: 'Primitives/FieldNote',
  component: FieldNote,
  args: { note: 'הכתובת מופיעה למתנדבים בלבד.' },
} satisfies Meta<typeof FieldNote>

export default meta
type Story = StoryObj<typeof meta>

export const NoteOnly: Story = {}
export const WithTooltip: Story = {
  args: { tooltip: 'המתנדבים רואים את הכתובת רק אחרי שהם נרשמים למשמרת.' },
}
export const TooltipOnly: Story = {
  args: { note: undefined, tooltip: 'מידע נוסף על השדה.' },
}
