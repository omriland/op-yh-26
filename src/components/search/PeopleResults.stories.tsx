import type { Meta, StoryObj } from '@storybook/react-vite'
import { sampleUsers } from '../../stories/fixtures/admin'
import { PeopleResults } from './PeopleResults'

const meta = {
  title: 'Features/Search/PeopleResults',
  component: PeopleResults,
  parameters: { auth: { role: 'admin' } },
  args: { people: sampleUsers, asTable: true, onOpen: () => {} },
} satisfies Meta<typeof PeopleResults>

export default meta
type Story = StoryObj<typeof meta>

/** Desktop: a table. Check it in both themes. */
export const Table: Story = {}
/** Mobile: cards, never a table. */
export const Cards: Story = { args: { asTable: false } }
export const SinglePerson: Story = { args: { people: sampleUsers.slice(0, 1) } }
