import type { Meta, StoryObj } from '@storybook/react-vite'
import { LegacyEventReport } from './LegacyEventReport'
import {
  LEGACY_REPORT_WITH_HITS,
  LEGACY_REPORT_WITHOUT_HITS,
} from '../../stories/fixtures/reports'

const meta = {
  title: 'Features/Reports/LegacyEventReport',
  component: LegacyEventReport,
  args: { report: LEGACY_REPORT_WITH_HITS },
} satisfies Meta<typeof LegacyEventReport>

export default meta
type Story = StoryObj<typeof meta>

/** Two cars with marked damage locations, so the damage table shows. */
export const WithDamage: Story = {}

/** One car and no damage marks: the damage table is left out. */
export const WithoutDamage: Story = { args: { report: LEGACY_REPORT_WITHOUT_HITS } }

/** A report with no number, date or call sign shows dashes instead. */
export const MissingDetails: Story = {
  args: {
    report: {
      ...LEGACY_REPORT_WITHOUT_HITS,
      eventNumber: '',
      eventDate: '',
      callSign: '',
      header: { ...LEGACY_REPORT_WITHOUT_HITS.header, actionsTaken: '', problems: '', route: '' },
    },
  },
}
