import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventEnrichments } from './EventEnrichments'

const meta = {
  title: 'Features/Events/EventEnrichments',
  component: EventEnrichments,
  args: { eventId: 'story-event' },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 560 }}>
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'העשרות על אירוע. ה-Supabase בסיפורים הוא דמה לא מקוון, ולכן הרשימה ריקה ושמירה נכשלת בהודעת שגיאה. ' +
          'לא ניתן להציג בלי שינוי קוד: רשימה עם העשרות, כוכב זהב, ומצב שגיאת טעינה ' +
          '(הדמה לא מאפשר לזרוע נתונים לקריאות rpc).',
      },
    },
  },
} satisfies Meta<typeof EventEnrichments>

export default meta
type Story = StoryObj<typeof meta>

/** Empty list. Type a comment and send it to see the offline save error. */
export const Empty: Story = {}
