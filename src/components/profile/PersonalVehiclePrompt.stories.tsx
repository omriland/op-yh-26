import { useEffect, useState, type ReactNode } from 'react'
import type { Decorator, Meta, StoryObj } from '@storybook/react-vite'
import { clearPersonalVehiclePromptDismissed } from '../../lib/personalVehiclePrompt'
import { supabase } from '../../lib/supabase'
import { PersonalVehiclePrompt } from './PersonalVehiclePrompt'

type QueryResult = { data: unknown; error: null }

/** A read-only query chain that resolves with fixed rows, whatever is chained on it. */
function createReadChain(result: QueryResult): unknown {
  return new Proxy(() => undefined, {
    get(_target, property) {
      if (property === 'then') {
        return (onFulfilled: (value: QueryResult) => unknown) =>
          Promise.resolve(result).then(onFulfilled)
      }
      return () => createReadChain(result)
    },
  })
}

function fakeTable(table: string): unknown {
  if (table === 'profiles') {
    return createReadChain({ data: { volunteer_status: 'active_volunteer' }, error: null })
  }
  return createReadChain({ data: [], error: null })
}

/** Shows a volunteer with no vehicle by swapping the mock's reads while the story is mounted. */
function VolunteerWithoutVehicle({ children }: { children: ReactNode }) {
  const client = supabase as unknown as { from: (table: string) => unknown }
  // Runs once, before the prompt's own effect reads the mock.
  const [originalFrom] = useState(() => {
    const original = client.from
    client.from = fakeTable
    clearPersonalVehiclePromptDismissed()
    return original
  })
  useEffect(() => {
    client.from = fakeTable
    return () => {
      client.from = originalFrom
    }
  }, [client, originalFrom])
  return <>{children}</>
}

const withVolunteerWithoutVehicle: Decorator = (Story) => (
  <VolunteerWithoutVehicle>
    <Story />
  </VolunteerWithoutVehicle>
)

const meta = {
  title: 'Features/Profile/PersonalVehiclePrompt',
  component: PersonalVehiclePrompt,
  args: { userId: 'story-responder', enabled: true },
  decorators: [withVolunteerWithoutVehicle],
} satisfies Meta<typeof PersonalVehiclePrompt>

export default meta
type Story = StoryObj<typeof meta>

/** The dialog opens because the volunteer has no personal vehicle on file. */
export const Open: Story = {}

/** Another login dialog is up, so the prompt stays closed. */
export const DisabledWhileAnotherDialogIsUp: Story = { args: { enabled: false } }
