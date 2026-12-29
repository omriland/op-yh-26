import { describe, expect, it, vi } from 'vitest'
import { readPoints } from './reportMedia'

type Row = { id: string; origin: string; event_date: string; police_event_id: string | null; is_demo: boolean; is_cancelled: boolean; location_lat: number | null; location_lng: number | null }
const { rows, calls } = vi.hoisted(() => ({ rows: [] as Row[], calls: [] as number[] }))
vi.mock('../supabase', () => ({
  supabase: {
    from: () => ({
      select: () => {
        let found = rows
        const answer = {
          eq: (column: keyof Row, value: string | boolean) => {
            found = found.filter((row) => row[column] === value)
            return answer
          },
          in: async (column: keyof Row, values: string[]) => {
            calls.push(values.length)
            return { data: found.filter((row) => values.includes(String(row[column]))), error: null }
          },
        }
        return answer
      },
    }),
  },
}))

const row = (id: string, more: Partial<Row> = {}): Row => ({ id, origin: 'manual', event_date: '2026-12-03', police_event_id: null, is_demo: false, is_cancelled: false, location_lat: null, location_lng: null, ...more })

describe('readPoints', () => {
  it('takes the point of the same event as it was written in a shift, never of another day or of a cancelled one', async () => {
    rows.splice(0, rows.length,
      row('own', { police_event_id: '1', location_lat: 32, location_lng: 35 }),
      row('twin', { police_event_id: '2' }),
      row('otherDay', { police_event_id: '3' }),
      row('none'),
      row('s1', { origin: 'shift', police_event_id: '1', location_lat: 1, location_lng: 1 }),
      row('s2', { origin: 'shift', police_event_id: '2', location_lat: 31, location_lng: 34 }),
      row('s0', { origin: 'shift', police_event_id: '2', is_cancelled: true, location_lat: 5, location_lng: 5 }),
      row('s22', { origin: 'shift', police_event_id: '2', location_lat: 6, location_lng: 6 }),
      row('s3', { origin: 'shift', police_event_id: '3', event_date: '2026-12-04', location_lat: 30, location_lng: 34 }))
    expect(await readPoints(['own', 'twin', 'otherDay', 'none'])).toEqual(new Map([['own', { lat: 32, lng: 35 }], ['twin', { lat: 31, lng: 34 }]]))
  })
  it('takes the point of the same event as it was written by hand, when the report shows the one of the shift', async () => {
    rows.splice(0, rows.length,
      row('hand', { police_event_id: '7', location_lat: 32, location_lng: 35 }),
      row('shift', { origin: 'shift', police_event_id: '7' }))
    expect(await readPoints(['shift'])).toEqual(new Map([['shift', { lat: 32, lng: 35 }]]))
  })
  it('asks for many events in several calls, because their ids travel in the address', async () => {
    rows.splice(0, rows.length, ...Array.from({ length: 400 }, (_, n) => row(`e${n}`, { location_lat: 32, location_lng: 35 })))
    calls.length = 0
    expect((await readPoints(rows.map(({ id }) => id))).size).toBe(400)
    expect(Math.max(...calls)).toBeLessThanOrEqual(200)
  })
})
