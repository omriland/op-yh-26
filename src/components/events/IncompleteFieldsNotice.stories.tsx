import type { Meta, StoryObj } from '@storybook/react-vite'
import { IncompleteFieldsNotice } from './IncompleteFieldsNotice'

const meta = {
  title: 'Features/Events/IncompleteFieldsNotice',
  component: IncompleteFieldsNotice,
  args: { fields: ['שעת סיום', 'ק״מ'], spoken: 'חסרים: שעת סיום · ק״מ' },
} satisfies Meta<typeof IncompleteFieldsNotice>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const OneField: Story = { args: { fields: ['מספר אירוע'], spoken: 'חסר: מספר אירוע' } }
export const ManyFields: Story = {
  args: {
    fields: ['מספר אירוע', 'אוק - מס', 'שלוחה', 'סוג אירוע', 'כביש', 'מיקום', 'מתנדב', 'שעות', 'ק״מ'],
    spoken: 'חסרים: כל פרטי האירוע',
  },
}
export const NoFieldsShowsNothing: Story = { args: { fields: [], spoken: '' } }
