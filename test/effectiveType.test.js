import { describe, it, expect } from 'vitest'
import { effectiveType, routeType, typesInUse, usesAnyType } from '../src/js/helpers/effectiveType.js'

const mixed = {
  tyyppi: 'variable_points',
  stages: [
    { id: 1, scoring_type: null, effective_type: 'variable_points' },
    { id: 2, scoring_type: 'fixed_points_best_n', effective_type: 'fixed_points_best_n' },
  ],
}

describe('effectiveType', () => {
  it('uses the stage effective_type, falling back to scoring_type then tyyppi', () => {
    expect(effectiveType(mixed, 1)).toBe('variable_points')
    expect(effectiveType(mixed, 2)).toBe('fixed_points_best_n')
    expect(effectiveType(mixed, '2')).toBe('fixed_points_best_n')
    expect(effectiveType({ tyyppi: 'sport', stages: [{ id: 3, scoring_type: 'checkpoint_points' }] }, 3)).toBe('checkpoint_points')
    expect(effectiveType(mixed, 99)).toBe('variable_points')
    expect(effectiveType(mixed, null)).toBe('variable_points')
  })
  it('an unmixed or unstaged comp falls back to tyyppi', () => {
    expect(effectiveType({ tyyppi: 'sport' }, 5)).toBe('sport')
    expect(effectiveType({ tyyppi: 'sport', stages: [{ id: 5, name: 'x' }] }, 5)).toBe('sport')
    expect(effectiveType(null, 1)).toBe(null)
  })
  it('routeType follows the route pivot stage_id', () => {
    expect(routeType(mixed, { pivot: { stage_id: 2 } })).toBe('fixed_points_best_n')
    expect(routeType(mixed, { pivot: { stage_id: null } })).toBe('variable_points')
    expect(routeType(mixed, undefined)).toBe('variable_points')
  })
  it('typesInUse / usesAnyType', () => {
    expect(typesInUse(mixed).sort()).toEqual(['fixed_points_best_n', 'variable_points'])
    expect(typesInUse({ tyyppi: 'sport' })).toEqual(['sport'])
    expect(usesAnyType(mixed, ['fixed_points_best_n'])).toBe(true)
    expect(usesAnyType({ tyyppi: 'sport' }, ['fixed_points_best_n'])).toBe(false)
  })
})
