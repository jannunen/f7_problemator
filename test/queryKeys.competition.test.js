import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@js/api', () => ({
  default: {
    getCompetition: vi.fn(),
    getCompResults: vi.fn(),
  },
}))

import api from '@js/api'
import { queries } from '@js/queryKeys'
import { setAuthToken } from '@js/authToken.js'

beforeEach(() => {
  api.getCompetition.mockReset()
  api.getCompResults.mockReset()
  setAuthToken(null)
})

describe('queries.competition', () => {
  it('calls api.getCompetition with {compid}', async () => {
    api.getCompetition.mockResolvedValue({ id: 7 })
    setAuthToken('a.real.jwt')

    await queries.competition(7).queryFn()

    expect(api.getCompetition).toHaveBeenCalledWith({ compid: 7 })
  })

  it('is disabled until a compid is given', () => {
    setAuthToken('a.real.jwt')

    expect(queries.competition(null).enabled.value).toBe(false)
    expect(queries.competition(7).enabled.value).toBe(true)
  })

  /**
   * JudgingComponent.vue can mount on a deep link before the JWT is restored
   * into axios's headers; the old code only re-dispatched getCompetition on
   * an isAuthenticated CHANGE, which never fires for a climber already
   * signed in when the page mounted, so `comp` never loaded for them. Also
   * gated here, like gyms/profile/competitions/etc.
   */
  it('is disabled until signed in, even with a compid', () => {
    expect(queries.competition(7).enabled.value).toBe(false)

    setAuthToken('a.real.jwt')

    expect(queries.competition(7).enabled.value).toBe(true)
  })
})

describe('queries.publicCompetition', () => {
  it('calls api.getCompetition with {compid, point_entry_key} and the /compkey prefix', async () => {
    api.getCompetition.mockResolvedValue({ id: 7 })

    await queries.publicCompetition(7, 'abc').queryFn()

    expect(api.getCompetition).toHaveBeenCalledWith({ compid: 7, point_entry_key: 'abc' }, '/compkey')
  })

  it('is disabled until a compid is given, without needing to be signed in', () => {
    expect(queries.publicCompetition(null, 'abc').enabled.value).toBe(false)
    expect(queries.publicCompetition(7, 'abc').enabled.value).toBe(true)
  })
})

describe('queries.compResults', () => {
  it('calls api.getCompResults with {compid}', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })
    setAuthToken('a.real.jwt')

    await queries.compResults(7).queryFn()

    expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7 })
  })

  it('is disabled until signed in, even with a compid', () => {
    expect(queries.compResults(7).enabled.value).toBe(false)

    setAuthToken('a.real.jwt')

    expect(queries.compResults(7).enabled.value).toBe(true)
  })
})

describe('queries.publicCompResults', () => {
  it('calls api.getCompResults with {compid, point_entry_key} and the /compkey prefix', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })

    await queries.publicCompResults(7, 'abc').queryFn()

    expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7, point_entry_key: 'abc' }, '/compkey')
  })

  it('is disabled until a compid is given, without needing to be signed in', () => {
    expect(queries.publicCompResults(null, 'abc').enabled.value).toBe(false)
    expect(queries.publicCompResults(7, 'abc').enabled.value).toBe(true)
  })
})

describe('queries.compResults with a stage', () => {
  it('test_compResults_with_a_stage_has_its_own_key_and_sends_the_stage', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })
    setAuthToken('a.real.jwt')

    const q = queries.compResults(7, 32)
    expect(q.queryKey.value).toEqual(['comp-results', 7, 32])
    await q.queryFn()
    expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7, stage: 32 })

    // a getter is read lazily
    const g = queries.compResults(() => 7, () => 31)
    expect(g.queryKey.value).toEqual(['comp-results', 7, 31])
  })

  it('test_compResults_without_a_stage_is_unchanged', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })
    setAuthToken('a.real.jwt')

    for (const stage of [undefined, null, () => null]) {
      api.getCompResults.mockClear()
      const q = queries.compResults(7, stage)
      expect(q.queryKey.value).toEqual(['comp-results', 7])
      await q.queryFn()
      expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7 })
    }
  })
})

describe('queries.publicCompResults with a stage', () => {
  it('test_publicCompResults_with_a_stage_has_its_own_key_and_sends_the_stage', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })

    const q = queries.publicCompResults(7, 'abc', 32)
    expect(q.queryKey.value).toEqual(['public-comp-results', 7, 32])
    await q.queryFn()
    expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7, point_entry_key: 'abc', stage: 32 }, '/compkey')
  })

  it('test_publicCompResults_without_a_stage_is_unchanged', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })

    const q = queries.publicCompResults(7, 'abc')
    expect(q.queryKey.value).toEqual(['public-comp-results', 7])
    await q.queryFn()
    expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7, point_entry_key: 'abc' }, '/compkey')
  })
})

describe('queries.publicCompResults for the public page', () => {
  it('test_publicCompResults_reads_a_key_that_arrives_after_mount_and_needs_no_sign_in', async () => {
    api.getCompResults.mockResolvedValue({ results: [] })
    let key = ''
    const q = queries.publicCompResults(() => 7, () => key, () => 32)
    expect(q.enabled.value).toBe(true)
    key = 'abc'
    await q.queryFn()
    expect(api.getCompResults).toHaveBeenCalledWith({ compid: 7, point_entry_key: 'abc', stage: 32 }, '/compkey')
  })
})
