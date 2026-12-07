import type { Meta, StoryObj } from '@storybook/react-vite'
import { HoverTip } from './HoverTip'

const meta = {
  title: 'Primitives/HoverTip',
  component: HoverTip,
  args: { mode: 'always', text: 'אירוע סגור שתועד במלואו', children: <span>הושלם (ריחוף או לחיצה)</span> },
} satisfies Meta<typeof HoverTip>

export default meta
type Story = StoryObj<typeof meta>

export const Always: Story = {}
export const FieldTheme: Story = { args: { theme: 'field' } }
export const RichContent: Story = {
  args: {
    text: undefined,
    content: (
      <ul style={{ margin: 0, paddingInlineStart: 16 }}>
        <li>חסר ק״מ סיום</li>
        <li>חסר תיעוד מתנדב</li>
      </ul>
    ),
  },
}
export const TruncateOnlyWhenClipped: Story = {
  args: { mode: 'truncate', text: 'שם ארוך מאוד של אירוע שנחתך בסוף השורה ומוצג במלואו בריחוף' },
  render: (args) => (
    <HoverTip {...args}>
      <span style={{ display: 'block', width: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        שם ארוך מאוד של אירוע שנחתך בסוף השורה ומוצג במלואו בריחוף
      </span>
    </HoverTip>
  ),
}
