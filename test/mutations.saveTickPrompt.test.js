import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const f7 = vi.hoisted(() => ({
  dialog: { confirm: vi.fn() },
  actions: { create: vi.fn() },
  views: { main: { router: { navigate: vi.fn(), currentRoute: { url: '/' } } } },
}))
vi.mock('framework7-vue', () => ({ f7 }))
vi.mock('@js/api', () => ({ default: { saveTick: vi.fn() } }))
vi.mock('@js/stores/rankings.store.js', () => ({ useRankingsStore: () => ({ fetchRankings: vi.fn() }) }))

import { mutations } from '@js/mutations'
import { queryClient } from '@js/queryClient'
import { useClimberStore } from '@js/stores/climber.store.js'
import { pinia } from '@js/stores/index.js'

const data = { problem: null, tick: { id: 1, problemid: 9 } }
const running = { id: 3, name: 'Open', participates: true, timespan_start: '2000-01-01 00:00:00', timespan_end: '2999-01-01 00:00:00' }
const run = (payload) => mutations.saveTick().onSuccess(data, payload)

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  const m = {}
  vi.stubGlobal('localStorage', { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v } })
  Object.values({ ...f7.dialog, ...f7.actions }).forEach((f) => f.mockReset())
  f7.views.main.router.navigate.mockReset()
  useClimberStore(pinia).setFromProfile({ id: 5 })
  queryClient.setQueryData(['alltime-ticks'], { ticks: [], tries: [] })
  queryClient.setQueryData(['competitions'], { ongoing: [running], upcoming: [] })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); queryClient.clear() })

describe('saveTick onSuccess comp prompt', () => {
  it('prompts for a running registered comp after a plain tick', () => {
    run({ ticktype: 'tick', problemid: 9 })
    vi.advanceTimersByTime(500)
    expect(f7.dialog.confirm).toHaveBeenCalledTimes(1)
    f7.dialog.confirm.mock.calls[0][2]()
    expect(f7.views.main.router.navigate).toHaveBeenCalledWith('/competitions/3')
  })
  it('does not prompt with a compid', () => {
    run({ ticktype: 'tick', problemid: 9, compid: 3 })
    vi.advanceTimersByTime(500)
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
  })
  it('does not prompt for a try', () => {
    run({ ticktype: 'try', problemid: 9 })
    vi.advanceTimersByTime(500)
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
  })
  it('does not prompt without cached competitions', () => {
    queryClient.removeQueries({ queryKey: ['competitions'] })
    run({ ticktype: 'tick', problemid: 9 })
    vi.advanceTimersByTime(500)
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
  })
  it('matches a back-dated tick against its own time', () => {
    run({ ticktype: 'tick', problemid: 9, created: new Date('1990-01-01T00:00:00Z') })
    vi.advanceTimersByTime(500)
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
  })
  it('a throwing f7 never breaks the mutation', () => {
    f7.dialog.confirm.mockImplementation(() => { throw new Error('boom') })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => { run({ ticktype: 'tick', problemid: 9 }); vi.advanceTimersByTime(500) }).not.toThrow()
  })
})
