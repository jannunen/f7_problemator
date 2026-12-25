import { describe, it, expect, vi } from 'vitest'
import { minOneTries, compTickTries, parseSportPoints, saveLoweredSportScore } from '../src/js/helpers/compTries.js'

describe('minOneTries', () => {
  it.each([[1, 1], [2, 2], [17, 17], ['3', 3], [2.9, 2]])('keeps %s as %s', (v, out) => {
    expect(minOneTries(v)).toBe(out)
  })
  it.each([0, -1, -5, null, undefined, NaN, '', 'abc', '0', 0.4, Infinity])('turns %s into 1', (v) => {
    expect(minOneTries(v)).toBe(1)
  })
})

describe('compTickTries', () => {
  it('an untouched row is one try, no bonus, no zones', () => {
    expect(compTickTries(undefined)).toEqual({ tries: 1, tries_bonus: 0, attempts_low_zone: null, attempts_high_zone: null })
  })
  it('a row where only the bonus was set no longer sends 0 tries', () => {
    expect(compTickTries({ tries: 0, sport_points: 0, tries_bonus: 3 })).toMatchObject({ tries: 1, tries_bonus: 3 })
  })
  it('an old tick stored with 0 tries is re-saved with 1', () => {
    expect(compTickTries({ tries: 0, tries_bonus: 0 }).tries).toBe(1)
  })
  it('keeps the user\'s tries', () => {
    expect(compTickTries({ tries: 4 }).tries).toBe(4)
  })
  it('keeps 0 / missing bonus as "no bonus recorded"', () => {
    expect(compTickTries({ tries: 2, tries_bonus: 0 }).tries_bonus).toBe(0)
    expect(compTickTries({ tries: 2, tries_bonus: NaN }).tries_bonus).toBe(0)
    expect(compTickTries({ tries: 2, tries_bonus: null }).tries_bonus).toBe(0)
    expect(compTickTries({ tries: 2 }).tries_bonus).toBe(0)
  })
  it('zones stay null until entered, then are at least 1', () => {
    expect(compTickTries({ tries: 2, attempts_low_zone: null, attempts_high_zone: NaN })).toMatchObject({ attempts_low_zone: null, attempts_high_zone: null })
    expect(compTickTries({ tries: 2, attempts_low_zone: 0, attempts_high_zone: 3 })).toMatchObject({ attempts_low_zone: 1, attempts_high_zone: 3 })
  })
})

describe('parseSportPoints (mirrors the backend SportPointsParser)', () => {
  it.each([
    ['33', 33],
    ['25.5', 25.5],
    ['25,5', 25.5],
    ['33+', 33.25],
    ['33-', 32.75],
    [' 33+ ', 33.25],
    ['25.5+', 25.25],
    ['TOP', 1000],
    ['1000', 1000],
    [1000, 1000],
    ['', ''],
    [undefined, ''],
  ])('%j -> %j', (raw, expected) => {
    expect(parseSportPoints(raw)).toBe(expected)
  })

  it('leaves anything else unparsed, as the backend does', () => {
    expect(parseSportPoints('abc')).toBe('abc')
    expect(parseSportPoints('top')).toBe('top')
  })
})

describe('saveLoweredSportScore', () => {
  const ok = () => Promise.resolve('ok')
  const fail = (err = new Error('nope')) => () => Promise.reject(err)

  it('saves straight through when there was no top to remove', async () => {
    const deleteTick = vi.fn(ok)
    const saveScore = vi.fn(ok)
    const restoreTick = vi.fn(ok)
    await saveLoweredSportScore({ hasTick: false, deleteTick, saveScore, restoreTick })
    expect(deleteTick).not.toHaveBeenCalled()
    expect(saveScore).toHaveBeenCalledTimes(1)
    expect(restoreTick).not.toHaveBeenCalled()
  })

  it('deletes the top first, then saves the new score, when both succeed', async () => {
    const order = []
    const deleteTick = vi.fn(() => { order.push('delete'); return ok() })
    const saveScore = vi.fn(() => { order.push('save'); return ok() })
    const restoreTick = vi.fn(ok)
    await saveLoweredSportScore({ hasTick: true, deleteTick, saveScore, restoreTick })
    expect(order).toEqual(['delete', 'save'])
    expect(restoreTick).not.toHaveBeenCalled()
  })

  it('never restores when the delete itself fails: nothing was removed', async () => {
    const err = new Error('delete failed')
    const deleteTick = fail(err)
    const saveScore = vi.fn(ok)
    const restoreTick = vi.fn(ok)
    await expect(saveLoweredSportScore({ hasTick: true, deleteTick, saveScore, restoreTick })).rejects.toBe(err)
    expect(saveScore).not.toHaveBeenCalled()
    expect(restoreTick).not.toHaveBeenCalled()
  })

  it('restores the deleted top when the new score fails to save, but still reports that failure', async () => {
    const err = new Error('save failed')
    const deleteTick = vi.fn(ok)
    const saveScore = fail(err)
    const restoreTick = vi.fn(ok)
    await expect(saveLoweredSportScore({ hasTick: true, deleteTick, saveScore, restoreTick })).rejects.toBe(err)
    expect(restoreTick).toHaveBeenCalledTimes(1)
  })

  it('still reports the original save failure even when the restore itself also fails', async () => {
    const err = new Error('save failed')
    const deleteTick = vi.fn(ok)
    const saveScore = fail(err)
    const restoreTick = fail(new Error('restore failed too'))
    await expect(saveLoweredSportScore({ hasTick: true, deleteTick, saveScore, restoreTick })).rejects.toBe(err)
  })
})
