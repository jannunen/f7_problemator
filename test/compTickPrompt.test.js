import { describe, it, expect, vi } from 'vitest'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { compsRunningAt, promptForRunningComps } from '../src/js/helpers/compTickPrompt.js'
dayjs.extend(utc)

const comp = (id, start, end, extra = {}) => ({ id, name: `C${id}`, timespan_start: start, timespan_end: end, participates: true, paidregistrations: [], ...extra })
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v } } }
const at = dayjs.utc('2026-12-19T10:00:00Z')

describe('compsRunningAt', () => {
  it('matches a registered comp whose window contains the time', () => {
    const data = { ongoing: [comp(1, '2026-12-19 08:00:00', '2026-12-19 20:00:00')], upcoming: [] }
    expect(compsRunningAt(data, 5, at).map((c) => c.id)).toEqual([1])
  })
  it('skips unregistered, ended, and not-yet-started comps', () => {
    const data = {
      ongoing: [comp(2, '2026-12-19 08:00:00', '2026-12-19 20:00:00', { participates: false }), comp(3, '2026-12-18 08:00:00', '2026-12-19 09:00:00')],
      upcoming: [comp(4, '2026-12-19 17:00:00', '2026-12-19 21:00:00')],
    }
    expect(compsRunningAt(data, 5, at)).toEqual([])
  })
  it('finds a comp in the upcoming list when its window is open, once only', () => {
    const c = comp(5, '2026-12-19 08:00:00', null)
    expect(compsRunningAt({ ongoing: [c], upcoming: [c] }, 1, at)).toHaveLength(1)
  })
  it('matches a back-dated tick against its own time, not now', () => {
    const data = { ongoing: [comp(6, '2026-12-19 08:00:00', '2026-12-19 12:00:00')], upcoming: [] }
    expect(compsRunningAt(data, 5, '2026-12-19T09:00:00Z')).toHaveLength(1)
    expect(compsRunningAt(data, 5, '2026-12-18T09:00:00Z')).toEqual([])
  })
  it('copes with missing data', () => {
    expect(compsRunningAt(null, 5, at)).toEqual([])
  })
})

describe('promptForRunningComps', () => {
  const setup = (extra = {}) => {
    const f7 = { dialog: { confirm: vi.fn() }, actions: { create: vi.fn(() => ({ open: vi.fn() })) } }
    const navigate = vi.fn()
    const t = (k, p) => (p ? `${k}:${p.name}` : k)
    return { f7, navigate, args: { t, f7, navigate, currentPath: '/', storage: mem(), now: at.local(), ...extra } }
  }
  it('one comp: confirm dialog, yes navigates to the comp', () => {
    const { f7, navigate, args } = setup()
    promptForRunningComps({ ...args, comps: [comp(1)] })
    expect(f7.dialog.confirm).toHaveBeenCalledTimes(1)
    expect(f7.actions.create).not.toHaveBeenCalled()
    expect(f7.dialog.confirm.mock.calls[0][0]).toBe('comps.tick_prompt_text:C1')
    f7.dialog.confirm.mock.calls[0][2]()
    expect(navigate).toHaveBeenCalledWith('/competitions/1')
  })
  it('several comps: actions sheet with a button per comp and a cancel', () => {
    const { f7, navigate, args } = setup()
    const open = vi.fn()
    f7.actions.create.mockReturnValue({ open })
    promptForRunningComps({ ...args, comps: [comp(1), comp(2)] })
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
    const { buttons } = f7.actions.create.mock.calls[0][0]
    expect(open).toHaveBeenCalled()
    expect(buttons[0].map((b) => b.text)).toEqual(['comps.tick_prompt_pick', 'C1', 'C2'])
    expect(buttons[1][0].text).toBe('comps.tick_prompt_not_now')
    buttons[0][2].onClick()
    expect(navigate).toHaveBeenCalledWith('/competitions/2')
  })
  it('asks once per comp per day, marking every comp shown', () => {
    const { f7, args } = setup()
    promptForRunningComps({ ...args, comps: [comp(1), comp(2)] })
    promptForRunningComps({ ...args, comps: [comp(1)] })
    promptForRunningComps({ ...args, comps: [comp(1), comp(2)] })
    expect(f7.actions.create).toHaveBeenCalledTimes(1)
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
    promptForRunningComps({ ...args, comps: [comp(1), comp(3)] })
    expect(f7.dialog.confirm).toHaveBeenCalledTimes(1) // only comp 3 is new
  })
  it('asks again the next day', () => {
    const { f7, args } = setup()
    promptForRunningComps({ ...args, comps: [comp(1)] })
    promptForRunningComps({ ...args, now: args.now.add(1, 'day'), comps: [comp(1)] })
    expect(f7.dialog.confirm).toHaveBeenCalledTimes(2)
  })
  it('skips the comp whose page is already open', () => {
    const { f7, args } = setup({ currentPath: '/competitions/1/entry' })
    promptForRunningComps({ ...args, comps: [comp(1)] })
    expect(f7.dialog.confirm).not.toHaveBeenCalled()
    promptForRunningComps({ ...args, currentPath: '/competitions/10', comps: [comp(1)] })
    expect(f7.dialog.confirm).toHaveBeenCalledTimes(1)
  })
  it('never throws when f7 does', () => {
    const { args } = setup()
    const f7 = { dialog: { confirm: () => { throw new Error('boom') } } }
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => promptForRunningComps({ ...args, f7, comps: [comp(1)] })).not.toThrow()
  })
})
