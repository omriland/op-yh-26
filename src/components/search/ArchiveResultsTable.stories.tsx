import type { Meta, StoryObj } from '@storybook/react-vite'
import { sampleArchiveRows } from '../../stories/fixtures/admin'
import { ArchiveResultsTable } from './ArchiveResultsTable'

const meta = {
  title: 'Features/Search/ArchiveResultsTable',
  component: ArchiveResultsTable,
  parameters: { auth: { role: 'admin' } },
  args: { rows: sampleArchiveRows, asTable: true, onOpen: () => {} },
} satisfies Meta<typeof ArchiveResultsTable>

export default meta
type Story = StoryObj<typeof meta>

/** Desktop: a table. Check it in both themes. */
export const Table: Story = {}
/** Mobile: cards, never a table. */
export const Cards: Story = { args: { asTable: false } }
