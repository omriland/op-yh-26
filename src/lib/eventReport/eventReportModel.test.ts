import { describe, expect, it } from 'vitest'
import type { EventDetail, EventResponderDetail } from '../events'
import type { TreatedPlate } from '../treatedPlates'
import {
  buildEventReport,
  canExportEventReport,
  eventReportFileName,
  type EventReport,
  type EventReportPhoto,
  type ReportSection,
} from './eventReportModel'

function treatedPlate(overrides: Partial<TreatedPlate> = {}): TreatedPlate {
  return {
    plate_type: 'yellow',
    plate_number: '1111111',
    model: 'מאזדה 3',
    color: 'לבן',
    left_where: 'שול ימני',
    manufacturer: null,
    logo_slug: null,
    details_status: 'ready',
    ...overrides,
  }
}

function responder(overrides: Partial<EventResponderDetail> = {}): EventResponderDetail {
  return {
    id: 'row-1',
    responder_id: 'user-1',
    started_at: '2026-12-20T21:48:00',
    ended_at: '2026-12-20T23:05:00',
    vehicle_plate: '1234567',
    total_km: 52,
    odometer_start: 48210,
    odometer_end: 48262,
    route: 'כביש 4',
    treatment_detail: 'פינוי לשול',
    emergency_means: true,
    treatment_notes: null,
    status: 'done',
    profile: { full_name: 'כונן ראשון', callsign: '201' },
    treated: [{ quantity: 2, kind: { name: 'פרטי' } }],
    treated_plates: [treatedPlate()],
    ...overrides,
  }
}

function eventDetail(overrides: Partial<EventDetail> = {}): EventDetail {
  return {
    id: 'event-1',
    shift_lead_id: 'lead-1',
    event_date: '2026-12-20',
    police_event_id: '48213',
    patrol_callsign: null,
    patrol_callsign_prefix: 'אביב',
    patrol_callsign_number: '411',
    started_at: '2026-12-20T21:40:00',
    ended_at: '2026-12-21T00:30:00',
    location: 'מחלף שורק',
    status: 'done',
    is_cancelled: false,
    origin: 'manual',
    shift_id: null,
    treatment_detail: null,
    treatment_notes: null,
    emergency_means: false,
    district: { name: 'שלוחה צפון' },
    event_type: { name: 'תאונה' },
    road: { name: 'כביש 4' },
    shift_lead: { full_name: 'ישראל ישראלי', callsign: '100' },
    secondary_leads: [],
    last_saved: null,
    shift: null,
    shared_treated: [],
    notes: 'הציר נפתח',
    event_type_detail: null,
    station: null,
    bus_lane: false,
    bus_lane_location: null,
    road_id: null,
    location_lat: null,
    location_lng: null,
    location_pin_source: null,
    updated_at: '2026-12-21T08:00:00Z',
    event_type_id: null,
    responders: [responder()],
    treated_plates: [],
    ...overrides,
  }
}

function shiftEventDetail(overrides: Partial<EventDetail> = {}): EventDetail {
  return eventDetail({
    origin: 'shift',
    shift_id: 'shift-1',
    started_at: null,
    ended_at: null,
    treatment_detail: 'משיכת הרכב לשול',
    treatment_notes: 'הנהג הזמין גרר',
    notes: null,
    on_site_patrol: 'אביב 7',
    shift: {
      shift_date: '2026-12-20',
      shift_kind: 'morning',
      // Winter time in Israel is UTC+2.
      starts_at: '2026-12-20T05:00:00Z',
      ends_at: '2026-12-20T13:00:00Z',
      vehicle_type: 'patrol_center',
      personal_vehicle: null,
    },
    shared_treated: [{ id: 'treated-1' }],
    treated_plates: [treatedPlate()],
    ...overrides,
  })
}

function report(event: EventDetail, sharedTreated: EventResponderDetail['treated'] = [], photos: EventReportPhoto[] = []): EventReport {
  return buildEventReport({
    event,
    sharedTreated,
    photos,
    issuedBy: 'מנהל לדוגמה',
    issuedAt: new Date('2026-12-24T11:30:00Z'),
  })
}

function section<K extends ReportSection['kind']>(source: EventReport, heading: string, kind: K) {
  const found = source.sections.find((candidate) => candidate.heading === heading)
  if (found?.kind !== kind) throw new Error(`missing ${kind} section ${heading}`)
  return found as Extract<ReportSection, { kind: K }>
}

function ledger(source: EventReport, heading: string): Record<string, string> {
  const { rows } = section(source, heading, 'ledger')
  return Object.fromEntries(rows.map((row) => [row.label, row.value]))
}

describe('canExportEventReport', () => {
  it('allows only admins', () => {
    expect(canExportEventReport(['admin'])).toBe(true)
    expect(canExportEventReport(['super_admin'])).toBe(true)
    expect(canExportEventReport(['responder', 'shift_lead', 'shift_manager'])).toBe(false)
    expect(canExportEventReport([])).toBe(false)
  })
})

describe('eventReportFileName', () => {
  it('uses the event number, and the date when there is none', () => {
    expect(eventReportFileName(eventDetail())).toBe('דוח-אירוע-48213.pdf')
    expect(eventReportFileName(eventDetail({ police_event_id: ' ' }))).toBe('דוח-אירוע-20.12.2026.pdf')
  })
})

describe('regular event report', () => {
  it('has the approved sections in order', () => {
    expect(report(eventDetail()).sections.map((entry) => entry.heading)).toEqual([
      'פרטי האירוע',
      'כוננים',
      'רכבים שטופלו',
      'תיעוד הטיפול',
      'הערות האחמ״ש',
    ])
  })

  it('heads the page with the event and who issued it, in Israel time', () => {
    const result = report(eventDetail())
    expect(result.title).toBe('דוח אירוע 48213')
    expect(result.subtitle).toBe('20.12.2026 · כביש 4 · מחלף שורק')
    expect(result.issuedBy).toBe('מנהל לדוגמה')
    expect(result.issuedAt).toBe('24.12.2026, 13:30')
  })

  it('names a road that is stored as a bare number', () => {
    expect(report(eventDetail({ road: { name: '446' } })).subtitle).toBe('20.12.2026 · כביש 446 · מחלף שורק')
  })

  it('lists the event details, with an overnight end marked', () => {
    expect(ledger(report(eventDetail()), 'פרטי האירוע')).toEqual({
      'סוג אירוע': 'תאונה',
      'תאריך': '20.12.2026',
      'מספר אירוע': '48213',
      'זמן התחלה': '21:40',
      'שלוחה': 'שלוחה צפון',
      'זמן סיום': '00:30 (+1)',
      'כביש': 'כביש 4',
      'אחמ״ש': 'ישראל ישראלי (100)',
      'מיקום': 'מחלף שורק',
      'או״ק ניידת': 'אביב 411',
      'נת״צ': 'לא',
      'סה״כ ק״מ': '52 ק״מ',
    })
  })

  it('names the main and secondary leads apart when there are both', () => {
    const rows = ledger(
      report(
        eventDetail({
          secondary_leads: [
            {
              user_id: 'lead-2',
              locked: false,
              added_at: '2026-12-20T20:00:00Z',
              profile: { full_name: 'פלונית אלמונית', callsign: '101' },
            },
          ],
        }),
      ),
      'פרטי האירוע',
    )
    expect(rows['אחמ״ש ראשי']).toBe('ישראל ישראלי (100)')
    expect(rows['אחמ״ש משני']).toBe('פלונית אלמונית (101)')
    expect(rows).not.toHaveProperty('אחמ״ש')
  })

  it('shows a dash for missing values and never a zero', () => {
    const result = report(
      eventDetail({
        district: null,
        ended_at: null,
        responders: [responder({ total_km: null, odometer_start: null, odometer_end: null, vehicle_plate: null })],
      }),
    )
    const rows = ledger(result, 'פרטי האירוע')
    expect(rows['שלוחה']).toBe('—')
    expect(rows['זמן סיום']).toBe('—')
    expect(rows['סה״כ ק״מ']).toBe('—')
    expect(section(result, 'כוננים', 'table').rows[0]).toEqual([
      'כונן ראשון', '201', '21:48', '23:05', '—', '—', '—', '—',
    ])
  })

  it('prints a miles vehicle in km only', () => {
    const miles = responder({ odometer_start: 84210, odometer_end: 84240, odometer_unit: 'mi', total_km: 48 })
    const table = section(report(eventDetail({ responders: [miles] })), 'כוננים', 'table')
    expect(table.rows[0]?.slice(-3)).toEqual(['135,578', '135,626', '48'])
  })

  it('totals the stored kilometres of all volunteers', () => {
    const table = section(
      report(eventDetail({ responders: [responder(), responder({ id: 'row-2', total_km: 38 })] })),
      'כוננים',
      'table',
    )
    expect(table.rows[0]).toEqual([
      'כונן ראשון', '201', '21:48', '23:05', '12-345-67', '48,210', '48,262', '52',
    ])
    expect(table.columns.map((column) => column.label)).toEqual([
      'שם', 'או״ק', 'התחלה', 'סיום', 'רכב הכונן', 'מד אוץ התחלה', 'מד אוץ סיום', 'ק״מ',
    ])
    expect(table.total).toEqual({ label: 'סה״כ ק״מ', value: '90' })
  })

  it('marks a volunteer who finished after midnight', () => {
    const late = responder({ ended_at: '2026-12-21T00:20:00' })
    expect(section(report(eventDetail({ responders: [late] })), 'כוננים', 'table').rows[0][3]).toBe('00:20 (+1)')
  })

  it('counts a zero, skips a missing value, and agrees with the event details', () => {
    const result = report(
      eventDetail({
        responders: [
          responder({ total_km: null }),
          responder({ id: 'row-2', total_km: 38 }),
          responder({ id: 'row-3', total_km: 0 }),
        ],
      }),
    )
    const table = section(result, 'כוננים', 'table')
    expect(table.rows.map((row) => row[7])).toEqual(['—', '38', '0'])
    expect(table.total?.value).toBe('38')
    expect(ledger(result, 'פרטי האירוע')['סה״כ ק״מ']).toBe('38 ק״מ')
  })

  it('lists each treated vehicle once even when two volunteers logged it', () => {
    const table = section(
      report(
        eventDetail({
          responders: [
            responder(),
            responder({
              id: 'row-2',
              treated_plates: [
                treatedPlate({ plate_number: '11-111-11' }),
                treatedPlate({
                  plate_type: 'military',
                  plate_number: 'צ-2222222',
                  model: null,
                  color: null,
                  left_where: null,
                }),
              ],
            }),
          ],
        }),
      ),
      'רכבים שטופלו',
      'table',
    )
    expect(table.columns.map((column) => column.label)).toEqual([
      'מספר רכב', 'יצרן ודגם', 'צבע', 'היכן הושאר',
    ])
    expect(table.rows).toEqual([
      ['11-111-11', 'מאזדה 3', 'לבן', 'שול ימני'],
      ['צ-2222222', '—', '—', '—'],
    ])
  })

  it('keeps what each volunteer wrote about the same vehicle', () => {
    const records = [
      treatedPlate({ left_where: null, color: 'לבן' }),
      treatedPlate({ left_where: 'תחנת דלק', color: 'לבן' }),
      treatedPlate({ left_where: 'חניון גרר', color: null }),
    ]
    const result = report(eventDetail({ responders: [responder({ treated_plates: records })] }))
    expect(section(result, 'רכבים שטופלו', 'table').rows).toEqual([
      ['11-111-11', 'מאזדה 3', 'לבן', 'תחנת דלק / חניון גרר'],
    ])
  })

  it('joins the manufacturer and the model without repeating it', () => {
    const plates = [
      treatedPlate({ plate_number: '1111111', manufacturer: 'טויוטה', model: 'קורולה' }),
      treatedPlate({ plate_number: '2222222', manufacturer: 'מאזדה', model: 'מאזדה 3' }),
      treatedPlate({ plate_number: '3333333', manufacturer: 'יונדאי', model: null }),
    ]
    const result = report(eventDetail({ responders: [responder({ treated_plates: plates })] }))
    expect(section(result, 'רכבים שטופלו', 'table').rows.map((row) => row[1])).toEqual([
      'טויוטה קורולה',
      'מאזדה 3',
      'יונדאי',
    ])
  })

  it('gives every volunteer their own treatment entry', () => {
    const { entries } = section(
      report(
        eventDetail({
          responders: [
            responder(),
            responder({
              id: 'row-2',
              profile: { full_name: 'כונן שני', callsign: '202' },
              route: null,
              emergency_means: false,
              treated: [],
              treatment_detail: 'אבטחה',
              treatment_notes: 'ללא',
            }),
          ],
        }),
      ),
      'תיעוד הטיפול',
      'entries',
    )
    expect(entries).toEqual([
      {
        title: 'כונן ראשון',
        caption: 'או״ק 201',
        rows: [
          { label: 'נתיב נסיעה', value: 'כביש 4' },
          { label: 'אמצעים', value: 'כן' },
          { label: 'רכבים שטופלו', value: 'פרטי × 2' },
          { label: 'פירוט הטיפול', value: 'פינוי לשול' },
          { label: 'הערות לטיפול', value: '—' },
        ],
      },
      {
        title: 'כונן שני',
        caption: 'או״ק 202',
        rows: [
          { label: 'נתיב נסיעה', value: '—' },
          { label: 'אמצעים', value: 'לא' },
          { label: 'רכבים שטופלו', value: '—' },
          { label: 'פירוט הטיפול', value: 'אבטחה' },
          { label: 'הערות לטיפול', value: 'ללא' },
        ],
      },
    ])
  })

  it('leaves the notes section out when there are no notes', () => {
    const headings = report(eventDetail({ notes: '  ' })).sections.map((entry) => entry.heading)
    expect(headings).not.toContain('הערות האחמ״ש')
  })

  it.each<Partial<EventDetail>>([
    { status: 'done' },
    { status: 'partial' },
    { status: 'draft' },
    { status: 'done', is_cancelled: true },
  ])('never prints the event status (%o)', (overrides) => {
    const printed = JSON.stringify([report(eventDetail(overrides)), report(shiftEventDetail(overrides))])
    for (const label of ['הושלם', 'תועד חלקית', 'אירוע בהזנה', 'ממתין לתיעוד', 'בוטל']) {
      expect(printed).not.toContain(label)
    }
  })

  it('says so when the event has no number', () => {
    expect(report(eventDetail({ police_event_id: null })).title).toBe('דוח אירוע ללא מספר')
  })
})

describe('event photos', () => {
  const photo = (overrides: Partial<EventReportPhoto>): EventReportPhoto => ({
    takenWhen: 'before_treatment',
    createdAt: '2026-12-20T20:00:00Z',
    caption: null,
    plates: [],
    jpeg: new Uint8Array(),
    ...overrides,
  })

  it('come before-treatment first, oldest first, each with its caption and vehicles', () => {
    const photos = [
      photo({ takenWhen: 'during_after_treatment', createdAt: '2026-12-20T19:00:00Z', caption: 'אחרי' }),
      photo({ createdAt: '2026-12-20T21:00:00Z', plates: [treatedPlate(), treatedPlate({ plate_type: 'police', plate_number: 'מ-222' })], caption: ' פגוש ' }),
      photo({ createdAt: '2026-12-20T20:00:00Z' }),
    ]
    expect(report(eventDetail(), [], photos).photos.map((entry) => entry.caption)).toEqual([
      'לפני הטיפול',
      'לפני הטיפול · 11-111-11 · מ-222 · פגוש',
      'במהלך/לאחר הטיפול · אחרי',
    ])
  })
})

describe('shift event report', () => {
  it('has the approved sections in order', () => {
    const result = report(shiftEventDetail())
    expect(result.title).toBe('דוח אירוע ממשמרת 48213')
    expect(result.sections.map((entry) => entry.heading)).toEqual([
      'פרטי האירוע',
      'פרטי המשמרת',
      'צוות המשמרת',
      'רכבים שטופלו',
      'תיעוד הטיפול',
    ])
  })

  it('shows the shift hours in Israel time and no event times or kilometres', () => {
    const result = report(shiftEventDetail())
    expect(ledger(result, 'פרטי המשמרת')).toEqual({
      'שם משמרת': 'בוקר',
      'סוג רכב': 'ניידת מרכז',
      'שעות': '07:00 עד 15:00',
      'תאריך המשמרת': '20.12.2026',
    })
    expect(ledger(result, 'פרטי האירוע')).toEqual({
      'סוג אירוע': 'תאונה',
      'תאריך': '20.12.2026',
      'מספר אירוע': '48213',
      'אחמ״ש': 'ישראל ישראלי (100)',
      'כביש': 'כביש 4',
      'ניידת במקום': 'אביב 7',
      'מיקום': 'מחלף שורק',
    })
  })

  it('shows the crew and their one shared report', () => {
    const crew = [responder({ treated: [], treatment_detail: null, treatment_notes: ' ' })]
    const result = report(shiftEventDetail({ responders: crew }), [{ quantity: 1, kind: { name: 'פרטי' } }])
    expect(section(result, 'צוות המשמרת', 'table').rows).toEqual([['כונן ראשון', '201']])
    expect(section(result, 'תיעוד הטיפול', 'entries').entries).toEqual([
      {
        rows: [
          { label: 'רכבים שטופלו', value: 'פרטי × 1' },
          { label: 'פירוט הטיפול', value: 'משיכת הרכב לשול' },
          { label: 'הערות', value: 'הנהג הזמין גרר' },
        ],
      },
    ])
  })

  it('lists the event vehicles together with the ones a volunteer logged', () => {
    const result = report(
      shiftEventDetail({
        treated_plates: [treatedPlate({ plate_number: '33-333-33' })],
        responders: [responder(), responder({ id: 'row-2', treated_plates: [treatedPlate({ plate_number: '3333333' })] })],
      }),
    )
    expect(section(result, 'רכבים שטופלו', 'table').rows.map((row) => row[0])).toEqual(['33-333-33', '11-111-11'])
  })

  it('keeps what a crew member wrote on their own row', () => {
    const { entries } = section(report(shiftEventDetail()), 'תיעוד הטיפול', 'entries')
    expect(entries).toHaveLength(2)
    expect(entries[1]).toEqual({
      title: 'כונן ראשון',
      caption: 'או״ק 201',
      rows: [
        { label: 'אמצעים', value: 'כן' },
        { label: 'רכבים שטופלו', value: 'פרטי × 2' },
        { label: 'פירוט הטיפול', value: 'פינוי לשול' },
        { label: 'הערות לטיפול', value: '—' },
      ],
    })
  })

  it('follows summer time', () => {
    const shift = {
      ...shiftEventDetail().shift!,
      shift_date: '2026-07-01',
      starts_at: '2026-07-01T04:00:00Z',
      ends_at: '2026-07-01T12:00:00Z',
    }
    expect(ledger(report(shiftEventDetail({ shift })), 'פרטי המשמרת')['שעות']).toBe('07:00 עד 15:00')
  })

  it('shows a dash for a shift without hours, and the plate of a private car', () => {
    const shift = {
      ...shiftEventDetail().shift!,
      starts_at: null,
      ends_at: null,
      vehicle_type: 'personal' as const,
      personal_vehicle: { plate_number: '1234567' },
    }
    const rows = ledger(report(shiftEventDetail({ shift })), 'פרטי המשמרת')
    expect(rows['שעות']).toBe('—')
    expect(rows['סוג רכב']).toBe('רכב פרטי')
    expect(rows['לוחית']).toBe('12-345-67')
  })
})
