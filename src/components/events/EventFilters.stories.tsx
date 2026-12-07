import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventFilters } from './EventFilters'
import { DEFAULT_EVENT_LIST_VIEW, type EventListView } from '../../lib/eventFilters'
import {
  ACTIVE_FILTERS_VIEW,
  FAILING_LOOKUPS_API,
  OFFLINE_FILTERS_API,
  PENDING_LOOKUPS_API,
} from '../../stories/fixtures/eventFilters'

type FiltersProps = React.ComponentProps<typeof EventFilters>

const BASE_ARGS: Omit<FiltersProps, 'view' | 'onViewChange' | 'query' | 'onQueryChange'> = {
  shiftLeadList: false,
  showOthersControl: true,
  defaultCaption: 'כל הממתינים · 30 ימים',
  userId: 'story-admin',
  api: OFFLINE_FILTERS_API,
  viewerRoles: ['admin'],
  resultCount: 24,
}

/** Holds the view and search text, the way the events page does. */
function FiltersHost(props: Partial<FiltersProps> & { initialView?: EventListView }) {
  const { initialView = DEFAULT_EVENT_LIST_VIEW, ...rest } = props
  const [view, setView] = useState(initialView)
  const [query, setQuery] = useState('')
  return (
    <EventFilters
      {...BASE_ARGS}
      {...rest}
      view={view}
      onViewChange={setView}
      query={query}
      onQueryChange={setQuery}
    />
  )
}

const meta = {
  title: 'Features/Events/EventFilters',
  component: EventFilters,
  parameters: {
    docs: {
      description: {
        component:
          'סרגל הסינון של רשימת האירועים: חיפוש, תצוגות שמורות, תקופה, סטטוס וכללי סינון. ' +
          'בנייד (מתחת ל־768 פיקסלים) מוצגים רק חיפוש וכפתור סינון. ' +
          'אין כאן שמירה אמיתית: שמירת תצוגה ומחיקתה נכשלות במכוון, והרשימות נקראות מנתוני דוגמה. '+
          ' כל המצבים של הרכיב ניתנים להצגה דרך ה־props, ואין מצב שדורש שינוי קוד.',
      },
    },
  },
  render: (args) => <FiltersHost {...args} />,
} satisfies Meta<typeof EventFilters>

export default meta
type Story = StoryObj<typeof meta>

/** Desktop, no rules: the whole row is visible. */
export const DesktopEmpty: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...BASE_ARGS, view: DEFAULT_EVENT_LIST_VIEW, onViewChange: () => undefined, query: '', onQueryChange: () => undefined },
}

/** Desktop with a status, the shifts toggle and three rule pills. */
export const DesktopActivePills: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...DesktopEmpty.args },
  render: (args) => <FiltersHost {...args} initialView={ACTIVE_FILTERS_VIEW} />,
}

/** Desktop inside the list card, as the table page uses it. */
export const DesktopAsCard: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...DesktopEmpty.args, asCard: true },
  render: (args) => <FiltersHost {...args} initialView={ACTIVE_FILTERS_VIEW} />,
}

/** The rule query failed: the list stays and the row offers a retry. */
export const DesktopRuleQueryError: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...DesktopEmpty.args, rulesError: { onRetry: () => undefined } },
  render: (args) => <FiltersHost {...args} initialView={ACTIVE_FILTERS_VIEW} />,
}

/** Phone: search plus a סינון button; the rest is folded away. */
export const PhoneEmpty: Story = {
  globals: { viewport: { value: 'mobile' } },
  args: { ...DesktopEmpty.args },
}

/** Phone with active rules; open the סינון button to see the pills. */
export const PhoneActivePills: Story = {
  globals: { viewport: { value: 'mobile' } },
  args: { ...DesktopEmpty.args },
  render: (args) => <FiltersHost {...args} initialView={ACTIVE_FILTERS_VIEW} />,
}

/** Phone with the rule query error. */
export const PhoneRuleQueryError: Story = {
  globals: { viewport: { value: 'mobile' } },
  args: { ...DesktopEmpty.args, rulesError: { onRetry: () => undefined } },
  render: (args) => <FiltersHost {...args} initialView={ACTIVE_FILTERS_VIEW} />,
}

/** The האירועים שלי list: its own search label and saved views. */
export const MineScope: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...DesktopEmpty.args, scope: 'mine', showOthersControl: false, viewerRoles: ['responder'] },
}

/** A responder filters by the leads on their own events only (leadFallback), not the unit's whole list. */
export const ResponderLeadFallback: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: {
    ...DesktopEmpty.args,
    scope: 'mine',
    showOthersControl: false,
    viewerRoles: ['responder'],
    leadFallback: [{ id: 'story-lead-dana', label: 'דנה לוי · שלום 5' }],
  },
}

/** Lookups never arrive: open the אחמ״ש or סוג רכב rule to see the loading state. */
export const LookupsLoading: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...DesktopEmpty.args, api: PENDING_LOOKUPS_API },
}

/** Lookups fail: open the אחמ״ש or סוג רכב rule to see the error state. */
export const LookupsFailed: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { ...DesktopEmpty.args, api: FAILING_LOOKUPS_API },
}
