import { ref, watch, onScopeDispose, getCurrentScope } from 'vue'

/** The backend refuses anything shorter. */
export const MIN_QUERY_LENGTH = 3

/** What is actually sent: trimmed, so "  abc " and "abc" share a cache entry. */
export const normalizeQuery = (q) => (typeof q === 'string' ? q.trim() : '')

/** Short queries mean "show the normal list", not "search". */
export const canSearch = (q) => normalizeQuery(q).length >= MIN_QUERY_LENGTH

/**
 * Hidden from the normal lists. A payload without `ispublic` at all (an
 * older response) is treated as public, never as hidden.
 */
export const isHidden = (comp) => comp != null && comp.ispublic != null && !Number(comp.ispublic)

/**
 * A competition the climber has to ask the venue about: hidden and without
 * ad hoc entry. The server's `contact_venue` is the truth; the fallback only
 * covers a response that lacks the field. Public comps never qualify.
 */
export const contactVenue = (comp) => {
  if (comp == null) return false
  if (typeof comp.contact_venue === 'boolean') return comp.contact_venue
  return isHidden(comp) && !Number(comp.adhocentry)
}

/** Whether a Register action may be offered. Server `can_register` wins. */
export const canRegister = (comp) => {
  if (comp == null) return false
  if (typeof comp.can_register === 'boolean') return comp.can_register
  return !contactVenue(comp)
}


/** True when a failed join_comp call was the venue refusal (HTTP 403 contact_venue). */
export const isContactVenueError = (err) => {
  const data = err?.response?.data ?? err
  return data?.code === 'contact_venue'
}

/**
 * Debounced copy of a ref: `debounced` follows `source` after `delay` ms of
 * quiet. Follows immediately when the source is cleared, so emptying the
 * field restores the normal list without waiting.
 */
export const useDebouncedValue = (source, delay = 350) => {
  const debounced = ref(source.value)
  let timer = null
  watch(source, (value) => {
    clearTimeout(timer)
    if (!normalizeQuery(value)) {
      debounced.value = value
      return
    }
    timer = setTimeout(() => { debounced.value = value }, delay)
  })
  if (getCurrentScope()) onScopeDispose(() => clearTimeout(timer))
  return debounced
}
