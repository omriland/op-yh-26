import type { Meta, StoryObj } from '@storybook/react-vite'
import { StampWithNote } from './StampWithNote'

const meta = {
  title: 'Primitives/StampWithNote',
  component: StampWithNote,
  args: { label: 'תועד חלקית', tone: 'partial' },
} satisfies Meta<typeof StampWithNote>

export default meta
type Story = StoryObj<typeof meta>

export const Plain: Story = {}
export const WithNote: Story = { args: { note: 'עודכן לפני שעה' } }
export const WithCaption: Story = { args: { caption: 'הוזן על ידי ראש המשמרת' } }
export const WithTip: Story = {
  args: { tip: 'עדיין חסרים ק״מ ושעת סיום', label: 'ממתין לתיעוד', tone: 'draft' },
}
export const Header: Story = { args: { header: true, label: 'הושלם', tone: 'done', note: 'נסגר היום' } }
