import type { Meta, StoryObj } from '@storybook/react-vite'
import { EventMediaGallery } from './EventMediaGallery'
import type { EventMediaSource } from '../../lib/eventMediaSource'
import type { EventMedia, EventMediaPlateOption } from '../../lib/eventMedia'

const EVENT_ID = 'story-event'
const VIEWER_ID = 'story-responder'

/** An inline picture, so a tile has something to show without a storage request. */
function samplePicture(color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="${color}"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

function samplePhoto(overrides: Partial<EventMedia>): EventMedia {
  return {
    id: 'story-photo',
    event_id: EVENT_ID,
    uploaded_by: VIEWER_ID,
    uploader_name: 'נועה כהן',
    treated_plate_ids: [],
    not_vehicle: false,
    caption: null,
    taken_when: 'before_treatment',
    storage_path: 'story/none.svg',
    mime_type: 'image/svg+xml',
    byte_size: 1000,
    width: 480,
    height: 360,
    created_at: '2026-11-18T19:30:00Z',
    signed_url: samplePicture('#8a8f98'),
    ...overrides,
  }
}

const SAMPLE_PHOTOS: EventMedia[] = [
  samplePhoto({ id: 'story-photo-1', caption: 'נזק בצד שמאל', treated_plate_ids: ['story-plate-1'] }),
  samplePhoto({ id: 'story-photo-2', taken_when: 'during_after_treatment', signed_url: samplePicture('#6b7480') }),
  samplePhoto({ id: 'story-photo-3', uploaded_by: 'story-other', uploader_name: 'אבי לוי', signed_url: samplePicture('#9aa3ad') }),
]

const SAMPLE_PLATES: EventMediaPlateOption[] = [
  { id: 'story-plate-1', plate_number: '12-345-67', model: 'קורולה', color: 'לבן', logo_slug: 'toyota' },
  { id: 'story-plate-2', plate_number: '765-43-210', model: 'מאזדה 3', color: 'אפור', logo_slug: 'mazda' },
]

const UPLOAD_BLOCKED = 'ספר הסיפורים אינו מעלה קבצים.'

/** Reads answer from the lists given; every write fails in memory, so nothing is sent anywhere. */
function offlineSource(media: EventMedia[], plates: EventMediaPlateOption[]): EventMediaSource {
  return {
    listMedia: () => Promise.resolve(media),
    listPlates: () => Promise.resolve(plates),
    upload: () => Promise.resolve({ ok: false, error: UPLOAD_BLOCKED }),
    setSubject: () => Promise.resolve({ ok: false, error: UPLOAD_BLOCKED }),
    remove: () => Promise.resolve({ ok: false, error: UPLOAD_BLOCKED }),
    linkPending: (_eventId, links) => Promise.resolve([...links]),
    coverage: () => Promise.resolve(new Set<string>()),
  }
}

const meta = {
  title: 'Features/Events/EventMediaGallery',
  component: EventMediaGallery,
  parameters: {
    docs: {
      description: {
        component:
          'גלריית התמונות והסרטונים של אירוע. הסיפורים מזריקים מקור נתונים בזיכרון (prop `source`), ' +
          'ולכן שום בקשה לא יוצאת לאחסון או ל־Supabase. בחירת קובץ בגלריה הניתנת לעריכה מגיעה לשגיאת ההעלאה, ' +
          'כך אפשר לראות את מסלול השגיאה. ' +
          'לא ניתן להציג בלי שינוי קוד: תצוגת קובץ HEIC בהמרה, כי היא תלויה בספריית המרה בדפדפן, ' +
          'וסרטונים אמיתיים, כי אין כתובת וידאו בנתוני הדוגמה.',
      },
    },
  },
  args: {
    eventId: EVENT_ID,
    canWrite: false,
    showEmptyCopy: true,
    viewerId: VIEWER_ID,
    source: offlineSource(SAMPLE_PHOTOS, SAMPLE_PLATES),
  },
} satisfies Meta<typeof EventMediaGallery>

export default meta
type Story = StoryObj<typeof meta>

/** Read only: photos without the add button. */
export const ReadOnly: Story = {}

/** Writable with two sample vehicles. Pick a file to reach the upload error. */
export const WritableWithVehicles: Story = {
  args: {
    canWrite: true,
    formVehicles: SAMPLE_PLATES.map((plate) => ({
      plate_number: plate.plate_number,
      model: plate.model,
      color: plate.color,
      logo_slug: plate.logo_slug,
    })),
  },
}

/** Writable, with the event's saved vehicles and no form. */
export const WritableSavedVehicles: Story = { args: { canWrite: true } }

/** Writable and empty: the first-photo prompt. Pick a file to see the upload error. */
export const EmptyWritable: Story = {
  args: { canWrite: true, source: offlineSource([], []) },
}

/** Read only and empty, with the explanatory copy. */
export const EmptyCopy: Story = {
  args: { source: offlineSource([], []), showEmptyCopy: true },
}

/** Read only and empty, without the copy. */
export const EmptyNoCopy: Story = {
  args: { source: offlineSource([], []), showEmptyCopy: false },
}

/** The error text the form passes in. */
export const WithError: Story = {
  args: { canWrite: true, error: 'יש לסיים את התמונות לפני השמירה.' },
}
