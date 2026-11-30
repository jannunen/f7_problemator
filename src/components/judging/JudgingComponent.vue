<template>
<f7-block v-if="comp != null" class="flex flex-col align-center items-center justify-center p-2">
  {{ t('comps.comp_type') }} : {{ comp.tyyppi }}
  <StageChips v-if="stages.length" :stages="stages" :model-value="stageId" @update:model-value="selectStage" />
  <BoulderJudging v-if="isBoulderingComp" :comp="comp" :stages="stages" :stage-id="stageId" :stage-closed="stageClosed" />
  <SportJudging v-if="isSportComp" :comp="comp" :stages="stages" :stage-id="stageId" :stage-closed="stageClosed" />
</f7-block>
</template>
<style >
.button {
  @apply mx-1 py-2 px-4 bg-indigo-500 text-white font-bold rounded-lg shadow-md hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-400 focus:ring-opacity-75;
}
.redButton {
  @apply mx-1 py-2 px-3 bg-red-500 text-white font-bold rounded-lg shadow-md hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-400 focus:ring-opacity-75;
}
</style>
<script setup>
import { computed,onMounted,ref } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys.js'
import BoulderJudging from './BoulderJudging.vue'
import SportJudging from './SportJudging.vue'
import StageChips from '../comps/StageChips.vue'
import { useCompStage } from '@js/useCompStage.js'
import { refetchWhileStaged } from '@helpers/compStages.js'
import { useI18n } from 'vue-i18n'
import { isBoulderingCompType, isSportCompType } from '../../js/helpers/compKind.js'
const { t } = useI18n()

const props = defineProps({
  compid : Number,
})
// queries.competition is also gated on isAuthenticated (see queryKeys.js):
// this page can mount on a deep link before the JWT is restored, and the
// old watch(isAuthenticated, ...) here never fired for a climber who was
// already signed in, so `comp` never loaded for them. The query model fixes
// both at once.
// A competition with stages is polled (its stages close and its next stage's
// entrants arrive while the sheet is open); any other is not, as before.
const { data: comp } = useQuery({ ...queries.competition(() => props.compid), refetchInterval: refetchWhileStaged })

const showCollapse = ref(false)
const routeIds = ref()
const sic = ref(null)
const contid = ref(null)
const ascents = ref([])
const hits = ref([])
const selected = ref(null)
const search = ref("")


const isBoulderingComp = computed(() => isBoulderingCompType(comp.value?.tyyppi))
const isSportComp = computed(() => isSportCompType(comp.value?.tyyppi))

// One stage at a time: empty stages (not staged, one stage, older backend)
// leaves both judging sheets exactly as they were.
const { stages, stageId, select, judgeBlock } = useCompStage(() => comp.value)
const stageClosed = computed(() => judgeBlock.value === 'locked')
// A tapped stage chip also reads the competition again (status, entrants).
const queryClient = useQueryClient()
const selectStage = (id) => {
  select(id)
  queryClient.invalidateQueries({ queryKey: queries.competition(props.compid).queryKey.value })
}

const count = ref(0)
</script>
