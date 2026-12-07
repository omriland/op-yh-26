import type { Meta, StoryObj } from '@storybook/react-vite'
import { ReportRunner } from './ReportRunner'
import {
  REPORT_KIND_EMPTY,
  REPORT_KIND_FAILING,
  REPORT_KIND_LOADING,
  REPORT_KIND_WITH_ROWS,
  SAMPLE_REPORT_VIEWER,
} from '../../stories/fixtures/reports'

const meta = {
  title: 'Features/Reports/ReportRunner',
  component: ReportRunner,
  args: {
    kind: REPORT_KIND_WITH_ROWS,
    viewer: SAMPLE_REPORT_VIEWER,
    asTable: true,
    onBack: () => undefined,
    onOpenEvent: () => undefined,
  },
  parameters: {
    docs: {
      description: {
        component:
          'A plain table report with a date range and search. Reports with grouping, row actions or the hover preview need the real report registry, which reads the database, so they are not shown here.',
      },
    },
  },
} satisfies Meta<typeof ReportRunner>

export default meta
type Story = StoryObj<typeof meta>

export const Table: Story = {}

export const Cards: Story = { args: { asTable: false } }

export const Loading: Story = { args: { kind: REPORT_KIND_LOADING } }

export const Empty: Story = { args: { kind: REPORT_KIND_EMPTY } }

export const LoadFailed: Story = { args: { kind: REPORT_KIND_FAILING } }
