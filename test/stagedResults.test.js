import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('axios', () => ({ default: { get: vi.fn(async () => ({ data: {} })) } }))

import axios from 'axios'
import api, { endpoint } from '../src/js/api.js'
import {
  isStagedEnvelope, envelopeColumns, envelopeCategories, envelopeCell,
  columnLabelKey, rowName, stageName, shownResults,
} from '../src/js/helpers/stagedResults.js'

const FALLBACK = [
  { key: 'amountTops', label: 'Tops', kind: 'num' },
  { key: 'olympicPoints', label: 'Points', kind: 'score' },
]
const scoreColumn = { key: 'score', label: 'Points', kind: 'score' }
const numColumn = { key: 'amountTops', label: 'Tops', kind: 'num' }

describe('stagedResults helpers', () => {
  it('test_isStagedEnvelope', () => {
    expect(isStagedEnvelope({ view: 'overall', stages: [] })).toBe(true)
    expect(isStagedEnvelope({ view: 'stage', stages: [{ id: 31, name: 'Qualifying' }] })).toBe(true)
    expect(isStagedEnvelope({ cups: [], comp: {}, results: {}, categories: [] })).toBe(false)
    expect(isStagedEnvelope(null)).toBe(false)
    expect(isStagedEnvelope({ view: 'overall' })).toBe(false)
    expect(isStagedEnvelope({ view: 'something', stages: [] })).toBe(false)
  })

  it('test_envelopeColumns_uses_the_backend_columns_and_falls_back_to_tops_and_points', () => {
    const columns = [numColumn, { key: 'amountCheckpoints', label: 'Checkpoints', kind: 'num' }, scoreColumn]
    expect(envelopeColumns({ columns })).toEqual(columns)
    expect(envelopeColumns({ columns: [{ label: 'x' }, numColumn] })).toEqual([numColumn])
    expect(envelopeColumns({})).toEqual(FALLBACK)
    expect(envelopeColumns({ columns: [] })).toEqual(FALLBACK)
    expect(envelopeColumns({ columns: [{ label: 'x' }] })).toEqual(FALLBACK)
    expect(envelopeColumns(null)).toEqual(FALLBACK)
  })

  it('test_envelopeCategories_handles_an_empty_array_and_orders_by_category_id', () => {
    expect(envelopeCategories({ results: [] })).toEqual([])
    expect(envelopeCategories({})).toEqual([])
    expect(envelopeCategories(null)).toEqual([])
    const men = { id: 3, nimi: 'Men' }
    const women = { id: 12, nimi: 'Women' }
    const a = { position: 1 }
    const b = { position: 2 }
    const cats = envelopeCategories({
      results: {
        12: { category: women, results: [a, b] },
        3: { category: men, results: { 7: b, 9: a } },
      },
    })
    expect(cats.map((c) => c.category.nimi)).toEqual(['Men', 'Women'])
    expect(cats[1].rows).toEqual([a, b])
    expect(cats[0].rows).toEqual([b, a])
    expect(envelopeCategories({ results: { 4: { category: men } } })[0].rows).toEqual([])
  })

  it('test_envelopeCell_rounds_scores_keeps_zero_and_blanks_missing', () => {
    expect(envelopeCell({ score: 173.39999999999998 }, scoreColumn)).toBe(173.4)
    expect(envelopeCell({ score: 0 }, scoreColumn)).toBe(0)
    expect(envelopeCell({}, scoreColumn)).toBe('')
    expect(envelopeCell({ score: null }, scoreColumn)).toBe('')
    expect(envelopeCell({ olympicPoints: 88.80000000000001 }, scoreColumn)).toBe(88.8)
    expect(envelopeCell({ score: null, olympicPoints: 12 }, scoreColumn)).toBe(12)
    expect(envelopeCell({ amountTops: 2.555 }, numColumn)).toBe(2.555)
    expect(envelopeCell({ amountTops: 0 }, numColumn)).toBe(0)
    expect(envelopeCell({}, numColumn)).toBe('')
  })

  it('test_columnLabelKey', () => {
    expect(columnLabelKey({ key: 'amountTops' })).toBe('results.tops')
    expect(columnLabelKey({ key: 'amountCheckpoints' })).toBe('results.checkpoints')
    expect(columnLabelKey({ key: 'score' })).toBe('results.points')
    expect(columnLabelKey({ key: 'olympicPoints' })).toBe('results.points')
    expect(columnLabelKey({ key: 'points' })).toBe('results.points')
    expect(columnLabelKey({ key: 'countedTops', label: 'Counted' })).toBe(null)
  })

  it('test_rowName', () => {
    expect(rowName({ climber: { etunimi: 'Ada', sukunimi: 'Lovelace' } })).toBe('Ada Lovelace')
    expect(rowName({ climbername: 'Grace Hopper' })).toBe('Grace Hopper')
    expect(rowName({})).toBe('')
  })

  it('test_stageName', () => {
    const data = { stages: [{ id: 31, name: 'Qualifying' }, { id: 32, name: 'Final' }] }
    expect(stageName(data, 32)).toBe('Final')
    expect(stageName(data, '31')).toBe('Qualifying')
    expect(stageName(data, 99)).toBe('')
    expect(stageName(data, null)).toBe('')
    expect(stageName({}, 31)).toBe('')
  })

  // The chosen view survives the 45 s refresh: the overall view follows the
  // polled envelope; a chosen stage shows its own response once loaded and the
  // last shown response until then (never an empty flash).
  it('test_shownResults_keeps_the_last_response_while_a_stage_loads', () => {
    const overall = { view: 'overall', stages: [], results: [] }
    const final = { view: 'stage', stages: [], results: [] }
    expect(shownResults(null, overall, undefined, null)).toBe(overall)
    expect(shownResults(32, overall, undefined, overall)).toBe(overall)
    expect(shownResults(32, overall, undefined, null)).toBe(overall)
    expect(shownResults(32, overall, final, overall)).toBe(final)
    expect(shownResults(32, overall, { error: 'x' }, final)).toBe(final)
  })
})

describe('api.getCompResults', () => {
  beforeEach(() => axios.get.mockClear())

  it('test_getCompResults_without_a_stage_sends_todays_url', async () => {
    await api.getCompResults({ compid: 7 })
    await api.getCompResults({ compid: 7, point_entry_key: 'abc', stage: null }, '/compkey')
    expect(axios.get.mock.calls[0][0]).toBe(endpoint + '/competitions/7/results/?json=true&key=undefined')
    expect(axios.get.mock.calls[1][0]).toBe(endpoint + '/compkey/competitions/7/results/?json=true&key=abc')
  })

  it('test_getCompResults_with_a_stage_appends_it', async () => {
    await api.getCompResults({ compid: 7, stage: 32 })
    await api.getCompResults({ compid: 7, point_entry_key: 'abc', stage: 0 }, '/compkey')
    expect(axios.get.mock.calls[0][0]).toBe(endpoint + '/competitions/7/results/?json=true&key=undefined&stage=32')
    expect(axios.get.mock.calls[1][0]).toBe(endpoint + '/compkey/competitions/7/results/?json=true&key=abc&stage=0')
  })
})
