import { useEffect } from 'react'
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { LegacyReportArchive } from './LegacyReportArchive'
import { __setLegacyFixtureProvider } from '../../lib/reports/legacyReport'
import { LEGACY_REPORTS } from '../../stories/fixtures/reports'

// The archive reads through the same provider the dev pages use, so no request is made.
function useSampleArchive(rows: typeof LEGACY_REPORTS) {
  __setLegacyFixtureProvider(async () => rows)
  useEffect(() => () => __setLegacyFixtureProvider(null), [])
}

function archiveWith(rows: typeof LEGACY_REPORTS): Decorator {
  return (Story) => {
    useSampleArchive(rows)
    return <Story />
  }
}

const meta = {
  title: 'Features/Reports/LegacyReportArchive',
  component: LegacyReportArchive,
  args: { onBack: () => undefined },
  decorators: [archiveWith(LEGACY_REPORTS)],
  parameters: {
    docs: {
      description: {
        component:
          'Search by call sign (999 matches two sample reports), event number (9001) or report id (DEMO-1). Data comes from three sample reports, never from the backend.',
      },
    },
  },
} satisfies Meta<typeof LegacyReportArchive>

export default meta
type Story = StoryObj<typeof meta>

export const Search: Story = {}

/** Every search finds nothing, so the empty state shows. */
export const NoReportsFound: Story = { decorators: [archiveWith([])] }
