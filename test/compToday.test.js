import { describe, it, expect } from 'vitest'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { compsHappeningToday, isRegisteredFor, wasAskedToday, markAskedToday } from '../src/js/helpers/compToday.js'
dayjs.extend(utc)

const now = dayjs.utc('2026-12-19T10:00:00Z').local()
const comp = (id, start, end, extra = {}) => ({ id, timespan_start: start, timespan_end: end, participates: true, paidregistrations: [], ...extra })
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v } } }

describe('compsHappeningToday', () => {
  it('includes a registered comp that is running now', () => {
    const data = { ongoing: [comp(1, '2026-12-19 08:00:00', '2026-12-19 20:00:00')], upcoming: [] }
    expect(compsHappeningToday(data, 5, now).map((c) => c.id)).toEqual([1])
  })
  it('includes a running comp even when the backend still lists it as upcoming', () => {
    const data = { ongoing: [], upcoming: [comp(2, '2026-12-19 09:00:00', '2026-12-19 21:00:00')] }
    expect(compsHappeningToday(data, 5, now).map((c) => c.id)).toEqual([2])
  })
  it('skips a registered comp that only starts later today: its tick time is not active yet', () => {
    const data = { ongoing: [], upcoming: [comp(7, '2026-12-19 17:00:00', '2026-12-19 21:00:00')] }
    expect(compsHappeningToday(data, 5, now)).toEqual([])
  })
  it('skips a comp that has ended', () => {
    const data = { ongoing: [comp(8, '2026-12-19 06:00:00', '2026-12-19 09:00:00')], upcoming: [] }
    expect(compsHappeningToday(data, 5, now)).toEqual([])
  })
  it('skips comps on other days, finished ones, and ones the climber is not in', () => {
    const data = {
      ongoing: [comp(3, '2026-12-17 08:00:00', '2026-12-19 09:00:00'), comp(4, '2026-12-19 08:00:00', '2026-12-19 20:00:00', { participates: false })],
      upcoming: [comp(5, '2026-12-21 10:00:00', '2026-12-21 18:00:00')],
    }
    expect(compsHappeningToday(data, 5, now)).toEqual([])
  })
  it('counts a paid registration by climber id, and lists a comp once', () => {
    const c = comp(6, '2026-12-19 08:00:00', null, { participates: false, paidregistrations: [{ id: 5 }] })
    expect(isRegisteredFor(c, 5)).toBe(true)
    expect(isRegisteredFor(c, 9)).toBe(false)
    expect(compsHappeningToday({ ongoing: [c], upcoming: [c] }, 5, now)).toHaveLength(1)
  })
  it('copes with no data', () => {
    expect(compsHappeningToday(null, 5, now)).toEqual([])
  })
})

describe('asked once a day', () => {
  it('remembers per comp and day, and forgets yesterday', () => {
    const s = mem()
    const c = { id: 1 }
    expect(wasAskedToday(c, now, s)).toBe(false)
    markAskedToday(c, now, s)
    expect(wasAskedToday(c, now, s)).toBe(true)
    expect(wasAskedToday({ id: 2 }, now, s)).toBe(false)
    expect(wasAskedToday(c, now.add(1, 'day'), s)).toBe(false)
    markAskedToday({ id: 3 }, now.add(1, 'day'), s)
    expect(JSON.parse(s.getItem('compToday.asked'))).toEqual([`3:${now.add(1, 'day').format('YYYY-MM-DD')}`])
  })
})
