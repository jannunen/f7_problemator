import { describe, it, expect } from 'vitest'
import { reactive, ref } from 'vue'
import { useCompStage } from '../src/js/useCompStage.js'

const Q = { id: 31, name: 'Qualifying', sort: 1, status: 'locked' }
const F = { id: 32, name: 'Final', sort: 2, status: 'open' }

describe('useCompStage', () => {
  it('test_stage_follows_the_current_stage_until_the_user_chooses', () => {
    const comp = reactive({ stages: [Q, F], current_stage_id: 31 })
    const s = useCompStage(() => comp)
    expect(s.stageId.value).toBe(31)
    comp.current_stage_id = 32
    expect(s.stageId.value).toBe(32)
    s.select(31)
    comp.current_stage_id = 31
    comp.current_stage_id = 32
    expect(s.stageId.value).toBe(31)
  })

  it('test_a_choice_that_is_no_longer_a_stage_falls_back_to_the_default', () => {
    const comp = reactive({ stages: [Q, F], current_stage_id: 32 })
    const s = useCompStage(() => comp)
    s.select(31)
    expect(s.stageId.value).toBe(31)
    comp.stages = [F, { id: 33, name: 'Super', sort: 3, status: 'open' }]
    expect(s.stageId.value).toBe(32)
  })

  it('test_block_and_problemsOf_follow_the_chosen_stage', () => {
    const comp = reactive({ stages: [Q, F], current_stage_id: 32, my_stage_ids: [31] })
    const s = useCompStage(() => comp)
    const a = { id: 1, pivot: { stage_id: 31 } }
    const b = { id: 2, pivot: { stage_id: 32 } }
    expect(s.block.value).toBe('not_in_stage')
    expect(s.problemsOf([a, b])).toEqual([b])
    s.select(31)
    expect(s.block.value).toBe('locked')
    expect(s.judgeBlock.value).toBe('locked')
    expect(s.problemsOf([a, b])).toEqual([a])
  })

  it('test_the_choice_survives_a_refetched_competition_object', () => {
    // A poll or an invalidation replaces the whole competition object.
    const comp = ref({ stages: [Q, F], current_stage_id: 32 })
    const s = useCompStage(() => comp.value)
    s.select(31)
    comp.value = { stages: [Q, { ...F, status: 'locked' }], current_stage_id: null, my_stage_ids: [31, 32] }
    expect(s.stageId.value).toBe(31)
    // Without a choice it follows the new payload's current stage.
    const other = ref({ stages: [Q, F], current_stage_id: 31 })
    const t = useCompStage(() => other.value)
    other.value = { stages: [Q, F], current_stage_id: 32 }
    expect(t.stageId.value).toBe(32)
  })

  it('test_everything_is_inert_without_stages', () => {
    const s = useCompStage(() => ({}))
    const x = [{ id: 1 }]
    expect(s.stages.value).toEqual([])
    expect(s.stageId.value).toBeNull()
    expect(s.block.value).toBeNull()
    expect(s.judgeBlock.value).toBeNull()
    expect(s.problemsOf(x)).toBe(x)
    expect(useCompStage(() => null).stageId.value).toBeNull()
  })
})
