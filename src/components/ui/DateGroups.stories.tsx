import type { Meta, StoryObj } from '@storybook/react-vite'
import { DateGroup, DateGroups } from './DateGroups'

const meta = {
  title: 'Primitives/DateGroups',
  component: DateGroups,
  args: { children: null },
} satisfies Meta<typeof DateGroups>

export default meta
type Story = StoryObj<typeof meta>

const cardStyle = { padding: 'var(--space-4)' }

export const Default: Story = {
  render: () => (
    <DateGroups>
      <DateGroup heading="היום">
        <div className="card" style={cardStyle}>תאונת דרכים, הרצל 12</div>
        <div className="card" style={cardStyle}>פינוי חולה, רחוב הגפן</div>
      </DateGroup>
      <DateGroup heading="אתמול">
        <div className="card" style={cardStyle}>אירוע בטיחות, נמל תל אביב</div>
      </DateGroup>
    </DateGroups>
  ),
}

export const LoggedGroup: Story = {
  render: () => (
    <DateGroups>
      <DateGroup heading="אירועים שתועדו" logged>
        <div className="card" style={cardStyle}>אירוע שהושלם, כביש 4</div>
        <div className="card" style={cardStyle}>אירוע שהושלם, שדרות רוטשילד</div>
      </DateGroup>
    </DateGroups>
  ),
}
