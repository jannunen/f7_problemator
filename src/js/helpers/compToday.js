import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { isCompRunning, parseBound } from './compWindow.js'
dayjs.extend(utc)

const KEY = 'compToday.asked'

/** Registered (and paid) for this comp? Same two signals the comp list uses. */
export const isRegisteredFor = (comp, climberId) =>
  !!comp?.participates ||
  (climberId != null && (comp?.paidregistrations || []).some((r) => r.id == climberId))

/**
 * The competitions this climber is registered for that happen today: running
 * right now, or starting later today (local day). Looks at both the ongoing
 * and the upcoming list, because a comp that starts this evening is still
 * "upcoming" to the backend. One that has already ended is never returned.
 */
export function compsHappeningToday(data, climberId, now = dayjs()) {
  const seen = new Set()
  const out = []
  for (const comp of [...(data?.ongoing || []), ...(data?.upcoming || [])]) {
    if (!comp || seen.has(comp.id)) continue
    seen.add(comp.id)
    if (!isRegisteredFor(comp, climberId)) continue
    const end = parseBound(comp.timespan_end)
    if (end && !now.isBefore(end)) continue // already over
    const start = parseBound(comp.timespan_start)
    const startsToday = !!start && start.local().isSame(now, 'day')
    if (isCompRunning(comp, now.utc()) || startsToday) out.push(comp)
  }
  return out
}

const defaultStorage = () => (typeof localStorage !== 'undefined' ? localStorage : null)
const marker = (comp, now) => `${comp.id}:${now.format('YYYY-MM-DD')}`

/** Has the climber already been asked about this comp today (on this device)? */
export function wasAskedToday(comp, now = dayjs(), storage = defaultStorage()) {
  try {
    return (JSON.parse(storage?.getItem(KEY) || '[]') || []).includes(marker(comp, now))
  } catch { return false }
}

/** Remember the question, whatever the answer, so it is asked once a day. */
export function markAskedToday(comp, now = dayjs(), storage = defaultStorage()) {
  if (!storage) return
  let list = []
  try { list = JSON.parse(storage.getItem(KEY) || '[]') || [] } catch { list = [] }
  const today = now.format('YYYY-MM-DD')
  list = list.filter((m) => m.endsWith(`:${today}`)) // drop yesterday's entries
  list.push(marker(comp, now))
  storage.setItem(KEY, JSON.stringify(list))
}
