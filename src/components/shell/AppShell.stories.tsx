import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppShell, NAV_ICONS, type AppView, type NavEntry } from './AppShell'
import { SHIFT_LEAD_NAV_SECTION } from '../../lib/sidebarCreate'
import { useIsDesktop } from '../../lib/useMediaQuery'

const RESPONDER_ENTRIES: NavEntry[] = [
  { view: 'mine', label: 'האירועים שלי', icon: NAV_ICONS.mine },
  { view: 'my_shifts', label: 'המשמרות שלי', icon: NAV_ICONS.my_shifts },
  { view: 'contacts', label: 'אנשי קשר', icon: NAV_ICONS.contacts },
  { view: 'map', label: 'מפה', icon: NAV_ICONS.map },
]

const SHIFT_LEAD_ENTRIES: NavEntry[] = [
  ...RESPONDER_ENTRIES,
  { view: 'events', label: 'אירועים', icon: NAV_ICONS.events, section: SHIFT_LEAD_NAV_SECTION },
  { view: 'shifts', label: 'משמרות', icon: NAV_ICONS.shifts, section: SHIFT_LEAD_NAV_SECTION },
  { view: 'reports', label: 'דוחות', icon: NAV_ICONS.reports, section: SHIFT_LEAD_NAV_SECTION },
]

type ShellDemoProps = {
  entries: NavEntry[]
  initialView: AppView
}

function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="stack-4">
      <h1 className="t-section">{title}</h1>
      <p className="t-body text-muted">דף לדוגמה. התוכן האמיתי של המסך נטען כאן.</p>
    </section>
  )
}

/** Same rule as the app: a sidebar on desktop, a bottom tab bar on phones. */
function ShellDemo({ entries, initialView }: ShellDemoProps) {
  const isDesktop = useIsDesktop()
  const [view, setView] = useState<AppView>(initialView)
  const current = entries.find((entry) => entry.view === view)
  return (
    <AppShell
      withSidebar={isDesktop}
      narrow={false}
      showSecurityBadge
      onOpenPrivacy={() => undefined}
      view={view}
      onNavigate={setView}
      onHome={() => setView(initialView)}
      entries={entries}
      onCreateEvent={() => undefined}
      feedbackPagePath={`/${view}`}
    >
      <PlaceholderPage title={current?.label ?? 'דף לדוגמה'} />
    </AppShell>
  )
}

const meta = {
  title: 'Features/Shell/AppShell',
  component: ShellDemo,
  parameters: {
    docs: {
      description: {
        component:
          'Shown with a placeholder page and the navigation the app builds for each role. The sidebar or bottom bar follows the viewport, so use the viewport toolbar. The user menu, role and impersonation pickers are not opened here, and the Cobrowse consent dialog never shows because no support session exists. Admin and super admin navigation is not shown: it depends on the page data that App.tsx loads.',
      },
    },
  },
} satisfies Meta<typeof ShellDemo>

export default meta
type Story = StoryObj<typeof meta>

export const ResponderPhone: Story = {
  parameters: { auth: { role: 'responder' } },
  globals: { viewport: { value: 'mobile' } },
  args: { entries: RESPONDER_ENTRIES, initialView: 'mine' },
}

export const ResponderDesktop: Story = {
  parameters: { auth: { role: 'responder' } },
  globals: { viewport: { value: 'desktop' } },
  args: { entries: RESPONDER_ENTRIES, initialView: 'mine' },
}

export const ShiftLeadPhone: Story = {
  parameters: { auth: { role: 'shift_lead' } },
  globals: { viewport: { value: 'mobile' } },
  args: { entries: SHIFT_LEAD_ENTRIES, initialView: 'events' },
}

export const ShiftLeadDesktop: Story = {
  parameters: { auth: { role: 'shift_lead' } },
  globals: { viewport: { value: 'desktop' } },
  args: { entries: SHIFT_LEAD_ENTRIES, initialView: 'events' },
}
