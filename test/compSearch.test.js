import { describe, it, expect, vi, afterEach } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import {
  MIN_QUERY_LENGTH, normalizeQuery, canSearch, contactVenue, canRegister, isHidden,
  isContactVenueError, useDebouncedValue,
} from '../src/js/helpers/compSearch.js'

describe('query rules', () => {
  it('needs 3 trimmed characters', () => {
    expect(MIN_QUERY_LENGTH).toBe(3)
    expect(canSearch('ab')).toBe(false)
    expect(canSearch('  ab  ')).toBe(false)
    expect(canSearch('abc')).toBe(true)
    expect(canSearch(' abc ')).toBe(true)
    expect(canSearch(null)).toBe(false)
  })
  it('normalizes by trimming', () => expect(normalizeQuery('  cup ')).toBe('cup'))
})

describe('contact_venue / can_register', () => {
  it('server fields are the truth', () => {
    expect(contactVenue({ contact_venue: true, ispublic: 1, adhocentry: 1 })).toBe(true)
    expect(contactVenue({ contact_venue: false, ispublic: 0, adhocentry: 0 })).toBe(false)
    expect(canRegister({ can_register: false, ispublic: 1 })).toBe(false)
    expect(canRegister({ can_register: true, ispublic: 0, adhocentry: 0 })).toBe(true)
  })
  it('falls back to !ispublic && !adhocentry', () => {
    expect(contactVenue({ ispublic: 0, adhocentry: 0 })).toBe(true)
    expect(contactVenue({ ispublic: '0', adhocentry: '0' })).toBe(true)
    expect(contactVenue({ ispublic: 0, adhocentry: 1 })).toBe(false)
    expect(canRegister({ ispublic: 0, adhocentry: 0 })).toBe(false)
    expect(canRegister({ ispublic: 0, adhocentry: 1 })).toBe(true)
  })
  it('public comps behave as today, whatever adhocentry says', () => {
    expect(contactVenue({ ispublic: 1, adhocentry: 0 })).toBe(false)
    expect(canRegister({ ispublic: 1, adhocentry: 0 })).toBe(true)
  })
  it('a payload without ispublic is public, not hidden', () => {
    expect(isHidden({ id: 1 })).toBe(false)
    expect(contactVenue({ id: 1 })).toBe(false)
    expect(isHidden({ ispublic: 0 })).toBe(true)
    expect(contactVenue(null)).toBe(false)
  })
})

describe('isContactVenueError', () => {
  it('reads the 403 body', () => {
    expect(isContactVenueError({ response: { data: { error: true, code: 'contact_venue' } } })).toBe(true)
    expect(isContactVenueError({ response: { data: { code: 'other' } } })).toBe(false)
    expect(isContactVenueError(new Error('x'))).toBe(false)
  })
})

describe('useDebouncedValue', () => {
  afterEach(() => vi.useRealTimers())
  const make = (delay) => {
    const scope = effectScope()
    const source = ref('')
    const debounced = scope.run(() => useDebouncedValue(source, delay))
    return { source, debounced, scope }
  }
  it('waits for quiet, then takes the last value', async () => {
    vi.useFakeTimers()
    const { source, debounced } = make(350)
    source.value = 'bou'; await nextTick()
    vi.advanceTimersByTime(300)
    source.value = 'boul'; await nextTick()
    vi.advanceTimersByTime(300)
    expect(debounced.value).toBe('')
    vi.advanceTimersByTime(60)
    expect(debounced.value).toBe('boul')
  })
  it('clearing the field applies at once', async () => {
    vi.useFakeTimers()
    const { source, debounced } = make(350)
    source.value = 'boulder'; await nextTick()
    vi.advanceTimersByTime(400)
    source.value = ''; await nextTick()
    expect(debounced.value).toBe('')
  })
  it('stops pending updates when the scope ends', async () => {
    vi.useFakeTimers()
    const { source, debounced, scope } = make(350)
    source.value = 'cup'; await nextTick()
    scope.stop()
    vi.advanceTimersByTime(500)
    expect(debounced.value).toBe('')
  })
})
