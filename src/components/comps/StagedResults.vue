<template>
  <div data-test="staged-results" class="staged-results">
    <stage-chips
      v-if="stages.length >= 2"
      :stages="chips"
      :model-value="chosenId ?? OVERALL"
      @update:model-value="choose"
    />
    <p v-if="shown === null && stageQuery.isError.value" data-test="staged-load-failed">{{ t('stages.load_failed') }}</p>
    <p v-else-if="shown === null" data-test="staged-loading">{{ t('global.loading') }}</p>
    <p v-else-if="!categories.length" data-test="staged-no-results">{{ t('stages.no_results') }}</p>
    <div v-for="(serie, i) in categories" :key="serie.category?.id ?? i" class="w-full">
      <div class="font-bold my-1">{{ serie.category?.nimi ?? serie.category?.name ?? '' }}</div>
      <table width="100%" class="text-gray-500 dark:text-gray-400">
        <thead>
          <tr>
            <th>{{ t('stages.position') }}</th>
            <th>{{ t('results.name') }}</th>
            <th>{{ t('results.team') }}</th>
            <th v-for="column in columns" :key="column.key">{{ columnLabelKey(column) ? t(columnLabelKey(column)) : column.label }}</th>
            <th v-if="showStageColumn">{{ t('stages.stage') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, r) in serie.rows"
            :key="(serie.category?.id ?? i) + '_' + (row.climber?.id ?? r)"
            class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-1"
          >
            <td>{{ row.position }}</td>
            <td>{{ rowName(row) }}</td>
            <td>{{ row.climber?.team }}</td>
            <td v-for="column in columns" :key="column.key">{{ envelopeCell(row, column) }}</td>
            <td v-if="showStageColumn">{{ stageName(shown, row.stage_id) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys'
import StageChips from './StageChips.vue'
import {
  envelopeColumns, envelopeCategories, envelopeCell, columnLabelKey, rowName, stageName, shownResults,
  OVERALL_CHIP, choiceFromChip, chosenStageId, resultChips,
} from '@helpers/stagedResults.js'

// The staged results of a competition with stages. The overall view is the
// envelope the parent already polls (45 s); a chosen stage is fetched here
// with its own 45 s poll. The choice is local state, so a refresh of either
// response never resets it.
const props = defineProps({
  envelope: { type: Object, required: true },
  compid: { type: [Number, String], default: null },
  pointEntryKey: { type: String, default: null },
  // The public comp-key page: its key may arrive after mount, so the route is
  // chosen by this flag, not by whether a key is there yet.
  public: { type: Boolean, default: false },
  // The stage shown first (null: Overall). Set only by tests (a server render
  // cannot tap a chip); no screen passes it.
  initialStage: { type: [Number, String], default: null },
})
const { t } = useI18n()
const OVERALL = OVERALL_CHIP

const stages = computed(() => (Array.isArray(props.envelope?.stages) ? props.envelope.stages.filter((s) => s && s.id != null) : []))
const chips = computed(() => resultChips(stages.value, t('stages.overall')))

const choice = ref(props.initialStage)
const chosenId = computed(() => chosenStageId(choice.value, stages.value))
const choose = (id) => { choice.value = choiceFromChip(id) }

const base = props.public
  ? queries.publicCompResults(() => props.compid, () => props.pointEntryKey, chosenId)
  : queries.compResults(() => props.compid, chosenId)
const stageQuery = useQuery({
  ...base,
  enabled: computed(() => base.enabled.value && chosenId.value !== null),
  refetchInterval: 45 * 1000,
})

const last = shallowRef(null)
const shown = computed(() => shownResults(chosenId.value, props.envelope, stageQuery.data.value, last.value))
watch(shown, (value) => { if (value !== null) last.value = value }, { immediate: true })

const columns = computed(() => (shown.value ? envelopeColumns(shown.value) : []))
const categories = computed(() => envelopeCategories(shown.value))
const showStageColumn = computed(() => shown.value?.view === 'overall' && stages.value.length >= 2)
</script>
