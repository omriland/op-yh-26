import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'
import { FormStickyFooter } from './FormStickyFooter'

const meta = {
  title: 'Primitives/FormStickyFooter',
  component: FormStickyFooter,
  args: { children: null },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof FormStickyFooter>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => (
    <FormStickyFooter>
      <Button variant="secondary">ביטול</Button>
      <Button>שמירת אירוע</Button>
    </FormStickyFooter>
  ),
}

export const SavingDisabled: Story = {
  render: () => (
    <FormStickyFooter>
      <Button variant="secondary" disabled>
        ביטול
      </Button>
      <Button loading loadingLabel="שומר…">
        שמירת אירוע
      </Button>
    </FormStickyFooter>
  ),
}

// A tall form behind the footer shows the scroll shadow cue.
export const OverTallForm: Story = {
  render: () => (
    <div style={{ height: 1400 }}>
      <p>טופס ארוך מאוד. יש לגלול כדי לראות את סרגל הפעולות.</p>
      <FormStickyFooter>
        <Button variant="secondary">ביטול</Button>
        <Button>שמירת אירוע</Button>
      </FormStickyFooter>
    </div>
  ),
}
