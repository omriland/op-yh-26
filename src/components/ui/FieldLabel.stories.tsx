import type { Meta, StoryObj } from '@storybook/react-vite'
import { FieldLabel } from './FieldLabel'

const meta = {
  title: 'Primitives/FieldLabel',
  component: FieldLabel,
  args: { htmlFor: 'sb-field-label', children: 'שם האירוע' },
  argTypes: { required: { control: 'boolean' }, hide: { control: 'boolean' } },
  render: (args) => (
    <div>
      <FieldLabel {...args} />
      <input id={args.htmlFor} className="field__input" defaultValue="מרוץ הכרמל" />
    </div>
  ),
} satisfies Meta<typeof FieldLabel>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Required: Story = { args: { required: true } }
// The label stays for assistive tech only; only the input is visible.
export const VisuallyHidden: Story = { args: { hide: true } }
