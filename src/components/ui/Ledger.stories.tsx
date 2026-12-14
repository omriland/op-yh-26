import type { Meta, StoryObj } from '@storybook/react-vite'
import { Ledger, LedgerRow } from './Ledger'

const meta = {
  title: 'Primitives/Ledger',
  component: Ledger,
  args: { children: null },
} satisfies Meta<typeof Ledger>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => (
    <Ledger>
      <LedgerRow label="סוג אירוע" value="תאונת דרכים" />
      <LedgerRow label="כתובת" value="הרצל 12, תל אביב" />
      <LedgerRow label="שעת פתיחה" value="14:35" numeric />
      <LedgerRow label="מספר אירוע" value="204518" numeric />
      <LedgerRow label="סימן קריאה" value="ניידת שמונה" numeric />
      <LedgerRow label="טלפון" value="050-1234567" numeric isolate />
    </Ledger>
  ),
}

export const MissingAndEmpty: Story = {
  render: () => (
    <Ledger>
      <LedgerRow label="ק״מ בתחילת משמרת" missing />
      <LedgerRow label="הערות" value="" />
      <LedgerRow label="שם המתנדב" value="דנה כהן" />
    </Ledger>
  ),
}

export const SingleRowMissing: Story = {
  render: () => (
    <Ledger>
      <LedgerRow label="ק״מ בסיום משמרת" missing />
    </Ledger>
  ),
}
