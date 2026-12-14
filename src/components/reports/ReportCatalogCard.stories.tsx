import type { Meta, StoryObj } from '@storybook/react-vite'
import { ReportCatalogCard } from './ReportCatalogCard'
import { REPORT_CATALOG_ENTRIES } from '../../stories/fixtures/reports'

const [firstEntry] = REPORT_CATALOG_ENTRIES

const meta = {
  title: 'Features/Reports/ReportCatalogCard',
  component: ReportCatalogCard,
  args: {
    ...firstEntry!,
    index: 0,
    onOpen: () => undefined,
  },
  argTypes: {
    variant: { control: 'inline-radio', options: ['red', 'default', 'gray', 'blue'] },
  },
} satisfies Meta<typeof ReportCatalogCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const ForcedVariant: Story = { args: { variant: 'default' } }

export const CustomCallToAction: Story = { args: { ctaLabel: 'לפתיחת ההקצאה' } }

/** The catalogue as the reports page lays it out: the colour repeats red, white, gray, blue. */
export const ColourCycle: Story = {
  render: () => (
    <ul className="report-catalog" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {REPORT_CATALOG_ENTRIES.map((entry, index) => (
        <li key={entry.id}>
          <ReportCatalogCard {...entry} index={index} onOpen={() => undefined} />
        </li>
      ))}
    </ul>
  ),
}
