import { ref, computed } from 'vue'
import {
  compStageList, defaultStageId, stageBlock, judgeStageBlock, problemsOfStage,
} from '@helpers/compStages.js'

/**
 * The stage the user is looking at on a competition page.
 *
 *   comp   () => the current competition object
 *
 * Follows the competition's current stage until the user picks one; a pick
 * that is no longer a stage of the list falls back to the default. Inert
 * (stageId null, nothing blocked, lists unchanged) without two or more stages.
 */
export function useCompStage(comp) {
  const choice = ref(null)
  const stages = computed(() => compStageList(comp()))
  const stageId = computed(() => {
    const list = stages.value
    if (!list.length) return null
    const picked = list.find((s) => choice.value !== null && String(s.id) === String(choice.value))
    return picked ? picked.id : defaultStageId(comp())
  })
  const select = (id) => { choice.value = id }
  const block = computed(() => (stageId.value === null ? null : stageBlock(comp(), stageId.value)))
  const judgeBlock = computed(() => (stageId.value === null ? null : judgeStageBlock(comp(), stageId.value)))
  const problemsOf = (problems) => problemsOfStage(problems, stages.value, stageId.value)
  return { stages, stageId, select, block, judgeBlock, problemsOf }
}
