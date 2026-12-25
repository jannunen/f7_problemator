<script setup>
import { useI18n } from 'vue-i18n'
import { computed, onMounted, ref, watch } from 'vue'
import useDebouncedRef, { debounce } from '@helpers/debouncedRef.js'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys.js'
import { mutations } from '@js/mutations.js'
import axios from 'axios'
import { checkpointOptions, checkpointDisplayLabel, CHECKPOINT_TYPES } from '@helpers/checkpoints.js'
import { toaster } from '@helpers/notifications.js'
import { routeType, usesAnyType } from '@helpers/effectiveType.js'
import api from '@js/api.js'
import { problemsOfStage, stageEntrants, judgeSubmit, ascentsOfStage, stageRefusal, refusalMessageKey, refusalMessageParams, stageSwitchReset, judgingResponseStillApplies } from '@helpers/compStages.js'
const { t } = useI18n()
const { mutateAsync: addTopJudgingMutate } = useMutation(mutations.addTopJudging())
const { mutateAsync: addCheckpointJudgingMutate } = useMutation(mutations.addCheckpointJudging())
const { mutateAsync: removeJudgeAscentMutate } = useMutation(mutations.removeJudgeAscent())
const props = defineProps({
  comp: Object,
  // A competition with stages (JudgingComponent's useCompStage): scored one
  // stage at a time through the stage-gated backend API. Empty: today's sheet.
  stages: { type: Array, default: () => [] },
  stageId: { type: [Number, String], default: null },
  stageClosed: { type: Boolean, default: false },
})
const isStaged = computed(() => props.stages.length > 0)
// A refused stage write is explained (true) and the competition read again,
// as the entry screens do; anything else is the caller's.
const queryClient = useQueryClient()
const handledAsStageRefusal = (err) => {
  const refusal = stageRefusal(err)
  if (refusal) {
    toaster(t(refusalMessageKey(refusal, { judge: true, stages: props.stages }), refusalMessageParams(refusal)))
    queryClient.invalidateQueries({ queryKey: queries.competition(props.comp.id).queryKey.value })
  }
  return refusal != null
}
const contid = ref(null)
const selected = ref(null)
const ascents = ref([])
const routeIds = ref('')
const triesTop = ref(1)
const triesBonus = ref(1)
// Tries to top can never be fewer than tries to bonus — the bonus hold sits
// before the top on the route, so reaching it can't take more tries than
// finishing it. Either side can be set directly (typed or a quick-pick
// button), so both directions are enforced here rather than per-control.
watch(triesBonus, (bonus) => { if (triesTop.value < bonus) triesTop.value = bonus })
watch(triesTop, (top) => { if (top < triesBonus.value) triesTop.value = triesBonus.value })
const hits = ref([])
const search = ref('')
const apiurl = 'https://pwa.problemator.fi'
// Mixed staged comps score each stage by its own type: the checkpoint picker
// is for routes of checkpoint stages, so it shows when any stage is one and
// the pickable routes are narrowed to those stages' routes (below).
const isCheckpointComp = computed(() => usesAnyType(props.comp, CHECKPOINT_TYPES))
const isCheckpointRoute = (p) => CHECKPOINT_TYPES.includes(routeType(props.comp, p))
// The plain top/bonus ascent form stays for routes of non-checkpoint stages; an
// unmixed checkpoint comp hides it exactly as before.
const showAscentForm = computed(() => !isCheckpointComp.value
  || (props.comp?.problems ?? []).some((p) => !isCheckpointRoute(p)))
const cpProblemId = ref('')
const cpProblem = computed(() => (props.comp.problems ?? []).find((p) => p.id == cpProblemId.value) ?? null)
const cpChoices = computed(() => checkpointOptions(cpProblem.value))
const cpProblems = computed(() =>
  [...problemsOfStage(props.comp.problems ?? [], props.stages, props.stageId)].filter(isCheckpointRoute).sort((a, b) => parseInt(a.pivot.num) - parseInt(b.pivot.num))
)
// Top is recorded via the ordinary ascent path (see pickCheckpoint below), not
// through this select, so it always stays its own button.
const cpCheckpointOnly = computed(() => cpChoices.value.filter((o) => o.value !== 'top'))
const cpTopOption = computed(() => cpChoices.value.find((o) => o.value === 'top'))
const cpHasMultipleCheckpoints = computed(() => cpCheckpointOnly.value.length > 1)
// This picker is a momentary action (pick a checkpoint, submit), not a toggle
// reflecting prior state, so the select resets to its placeholder after each pick.
const onCpSelectChange = (e) => {
  const v = e.target.value
  e.target.value = ''
  if (v === '') return
  const opt = cpCheckpointOnly.value.find((o) => String(o.value) === v)
  if (opt) pickCheckpoint(opt)
}
const pickCheckpoint = (opt) => {
  if (props.stageClosed) return
  if (isNaN(parseInt(contid.value))) {
    alert('Cannot add without contender id')
    return
  }
  if (cpProblem.value == null) {
    alert(t('judging.pick_problem'))
    return
  }
  if (opt.value === 'top') {
    // Reaching the top is an ordinary judged ascent (tries etc.) through the
    // same CompetitionsController@addAscent route; toast only once it succeeded.
    addTopJudgingMutate({
        compid: props.comp.id,
        contender: contid.value,
        problemid: cpProblem.value.id,
        tries_top: triesTop.value,
        tries_bonus: triesBonus.value,
      })
      .then(() => toaster(t('judging.top_recorded')))
      .catch((err) => handledAsStageRefusal(err) || toaster(err?.response?.data?.message || err?.message || t('judging.top_failed')))
    return
  }
  // Capture at send-time: the judge may switch cpProblemId (and therefore
  // cpChoices) before this request resolves, which would otherwise label the
  // toast with the NEW problem's checkpoints instead of the recorded one.
  const choicesAtCall = cpChoices.value
  addCheckpointJudgingMutate({
      compid: props.comp.id,
      contender: contid.value,
      problemid: cpProblem.value.id,
      checkpoint: opt.value,
    })
    .then((ret) => {
      // Show what the server stored (it keeps the highest), not what was tapped.
      if (ret && ret.ok === true && ret.checkpoint != null) {
        const label = checkpointDisplayLabel(choicesAtCall, ret.checkpoint, t)
        // escapeParameter: the label is routesetter-authored free text, validated
        // server-side only as "a string, at most 40 chars" (no HTML stripping).
        // toaster() hands this straight to Framework7's notification, which renders
        // its subtitle as HTML without escaping, so an unescaped label would be a
        // stored XSS. escapeParameter HTML-entity-escapes the {label} interpolation
        // before the message is formatted, so a label like '<img onerror=...>' comes
        // out as literal text ('&lt;img onerror=...&gt;'), never as markup.
        toaster(t('judging.checkpoint_recorded_label', { label }, { escapeParameter: true }))
      } else {
        toaster(ret?.message || t('judging.checkpoint_failed'))
      }
    })
    .catch((err) => handledAsStageRefusal(err) || toaster(err?.response?.data?.message || err?.message || t('judging.checkpoint_failed')))
}
const clearSearch= () => {
 search.value = ''
 hits.value = [] 
}
// Shown rows: with stages only the chosen stage's (each row's stage_id).
const shownAscents = computed(() => (isStaged.value ? ascentsOfStage(ascents.value, props.stages, props.stageId) : ascents.value))
const fetchAscents = () => {
  if (isStaged.value) return fetchStagedAscents()
  const url =
    apiurl +
    '/t/problemator/competitions/contender/_list_points/?format=json&contid=' +
    contid.value +
    '&compid=' +
    props.comp.id +
    '&spessukey=jekkukey'
  axios
    .get(url)
    .then((r) => r.data)
    .then((data) => {
      ascents.value = Object.keys(data.points).map((key) => data.points[key])
    })
}

const addAscent = () => {
  if (props.stageClosed) return
  if (isNaN(parseInt(contid.value))) {
    alert('Cannot add without contender id')
    return
  }
  if (routeIds.value == '') {
    alert('Cannot add without route id(s)')
    return
  }
  const submit = judgeSubmit({
    comp: props.comp,
    stages: props.stages,
    stageId: props.stageId,
    contender: contid.value,
    numbersText: routeIds.value,
    triesTop: triesTop.value,
    triesBonus: triesBonus.value,
  })
  if (submit.action === 'legacy') return addLegacyAscent()
  if (submit.action === 'toast_unknown') {
    toaster(t('judging.unknown_route_numbers', { numbers: submit.unknown.join(', ') }, { escapeParameter: true }))
    return
  }
  if (submit.action === 'empty') {
    alert('Cannot add without route id(s)')
    return
  }
  return addStagedAscent(submit.payload)
}

// A competition with stages: the gated backend route, never the legacy host.
// The chosen stage/contender are captured now: if either changed by the time
// this resolves, the response is another context's and must not be shown.
const addStagedAscent = (payload) => {
  const requested = { stageId: props.stageId, contid: contid.value }
  return api.addCompAscent(payload)
    .then((ret) => {
      if (ret?.error) {
        toaster(ret.message)
        return
      }
      if (!judgingResponseStillApplies(requested, { stageId: props.stageId, contid: contid.value })) return
      ascents.value = Array.isArray(ret?.ascents) ? ret.ascents : []
    })
    .catch((err) => handledAsStageRefusal(err) || toaster(err?.response?.data?.message || t('judging.add_failed')))
}
const fetchStagedAscents = () => {
  if (isNaN(parseInt(contid.value))) return
  return api.fetchCompAscents({ compid: props.comp.id, contenderid: contid.value })
    .then((data) => {
      ascents.value = Array.isArray(data) ? data : []
    })
}

const addLegacyAscent = () => {
  const url =
    apiurl + '/t/problemator/competitions/contender/add_ascent/?spessukey=jekkukey'
  const params = {
    json: true,
    contender: contid.value,
    routeid: routeIds.value,
    tries_bonus: triesBonus.value,
    tries_top: triesTop.value,
    frm_compid: props.comp.id,
    comp_id: props.comp.id,
  }
  return axios
    .post(url, params)
    .then((r) => r.data)
    .then((data) => {
      console.log(data)
      ascents.value = Object.keys(data.points).map((key) => data.points[key])
    })
    .catch((err) => {
      console.log(err)
    })
}

const removeAscent = (tickid) => {
  if (props.stageClosed) return
  if (isStaged.value) {
    return removeJudgeAscentMutate({ compid: props.comp.id, tickid })
      .then(() => fetchStagedAscents())
      .catch((err) => {
        if (handledAsStageRefusal(err)) return
        toaster(t('comps.delete_failed'))
        console.log(err)
      })
  }
  const url =
    apiurl +
    '/t/problemator/competitions/problem/del_ascent/?tickid=' +
    tickid +
    '&compid=' +
    props.comp.id +
    '&spessukey=jekkukey'
  axios
    .get(url)
    .then((r) => r.data)
    .then((data) => {
      fetchAscents(props.comp.id, contid.value)
    })
}
const clearContender = () => {
  selected.value = null
  contid.value = null
  search.value = null
  ascents.value = []
}
const selectContender = (hit) => {
  if (hit != null) {
    console.log(hit.nimi)
    selected.value = hit
    search.value = hit.nimi
    contid.value = hit.id
    hits.value = []
  }
}
const fetchContender = debounce(() => {
  selected.value = null
  hits.value = []
  // Find  from local paidregistrations
  const contenders = props.comp.paidregistrations
  const found = contenders.filter((contender) => {
    const lower = search.value.toLowerCase()
    if (contender.etunimi.toLowerCase().includes(lower)) {
        return true
        }
    if (contender.sukunimi.toLowerCase().includes(lower)) {
        return true
      }
      return false

    })
  // With stages: only the chosen stage's entrants.
  hits.value = isStaged.value ? stageEntrants(props.comp, props.stageId, found) : found
}, 200)

// Another stage: its routes are other routes, and a contender who is not
// among its entrants is no longer the one being judged.
watch(() => props.stageId, (now, before) => {
  if (!isStaged.value || String(now) === String(before)) return
  const reset = stageSwitchReset(props.comp, now, { contid: contid.value, selected: selected.value })
  if (reset.clearRoutes) {
    routeIds.value = ''
    cpProblemId.value = ''
  }
  hits.value = []
  if (reset.clearContender) clearContender()
})
</script>
<template>
  <h1 class="my-1 font-bold text-xl">Judging sheet - bouldering</h1>

  <form v-if="comp != null" action="" name="add_ascents" id="add_ascents">
    <h1 class="my-1 font-bold text-xl">{{ comp.compname }}</h1>
    <div v-if="stageClosed" data-test="stage-block" role="status" class="my-2 p-2 font-bold bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100 border border-red-700 rounded-md">
      {{ t('stages.stage_closed') }}
    </div>

    <div class="my-2">
      Start writing any part of the contender name. Or use number in shirt. You can even
      use first letters of first AND last name.
    </div>

    <div>
      <div v-if="selected != null" class="font-bold text-center">
        {{ selected.id }} {{ selected.nimi }}
      </div>
      <f7-list no-hairlines-md class="m-0 p-0">
        <f7-list-input
          :label="t('judging.contender_name')"
          type="text"
          @keyup="fetchContender"
          :placeholder="t('judging.name_placeholder')"
          clear-button
          v-model:value="search"
          @input:clear="clearContender"
        >
        </f7-list-input>
      </f7-list>
      <div
        v-if="hits.length > 0"
        class="relative m-2 border-2 rounded-md border-black bg-white w-11/12 h-1/2"
      >
        Choose a contender
        <ul>
          <li
            v-for="hit in hits"
            :key="hit.id"
            class="my-1 border border-gray-700 mx-4 text-center py-1 px-2 bg-blue-400"
          >
            <div @click="() => selectContender(hit)">
              {{ hit.name }} <small class="self-end">{{ hit.id }}</small>
            </div>
          </li>
          <li class="redButton my-2" @click="clearSearch" > Close </li>
        </ul>
      </div>
    </div>

    <div v-if="isCheckpointComp" class="mb-3 p-2 bg-gray-100 dark:bg-gray-800 rounded-md" data-test="checkpoint-picker">
      <select v-model="cpProblemId" :disabled="stageClosed" class="w-full border border-black rounded-md p-2 mb-2">
        <option value="">{{ t('judging.pick_problem') }}</option>
        <option v-for="p in cpProblems" :key="p.id" :value="p.id">{{ p.pivot.num }} {{ p.tag ?? '' }}</option>
      </select>
      <div v-if="cpProblem != null">
        <div class="text-sm font-bold mb-1">{{ t('judging.highest_point') }}</div>
        <div v-if="cpHasMultipleCheckpoints" class="flex flex-row flex-wrap items-center gap-2">
          <select
            class="p-select flex-1 min-w-0"
            style="font-size: 0.875rem; line-height: 1.2; height: auto; padding-top: 0.375rem; padding-bottom: 0.375rem"
            data-test="checkpoint-select"
            :disabled="stageClosed"
            value=""
            @change="onCpSelectChange"
          >
            <option value="" disabled>{{ t('comps.select_checkpoint') }}</option>
            <option v-for="opt in cpCheckpointOnly" :key="opt.value" :value="opt.value">
              {{ checkpointDisplayLabel(cpChoices, opt.value, t) }} ({{ opt.points }})
            </option>
          </select>
          <button
            type="button"
            class="px-3 py-2 rounded text-sm font-bold text-white bg-yellow-500"
            data-test="chip-top"
            :disabled="stageClosed"
            @click="() => pickCheckpoint(cpTopOption)"
          >
            {{ checkpointDisplayLabel(cpChoices, cpTopOption.value, t) }} ({{ cpTopOption.points }})
          </button>
        </div>
        <div v-else class="flex flex-row flex-wrap gap-2">
          <button
            v-for="opt in cpChoices"
            :key="opt.value"
            type="button"
            class="px-3 py-2 rounded text-sm font-bold text-white"
            :class="opt.value === 'top' ? 'bg-yellow-500' : 'bg-indigo-500'"
            :disabled="stageClosed"
            @click="() => pickCheckpoint(opt)"
          >
            {{ checkpointDisplayLabel(cpChoices, opt.value, t) }} ({{ opt.points }})
          </button>
        </div>
      </div>
    </div>

    <f7-list v-if="showAscentForm" no-hairlines-md class="mb-2 p-0">
      <f7-list-input
        label="Route numbers (comma separated)"
        type="text"
        clear-button
        v-model:value="routeIds"
      >
      </f7-list-input>
    </f7-list>

    <div class="flex flex-col">
      <div class="control-label" for="tries_top">Tries to top</div>
      <div class="flex flex-row justify-between">
        <input
          type="number"
          v-model="triesTop"
          class="font-bold border border-black text-center w-8 p-1"
          name="tries_top"
          size="3"
        />
        <button @click="triesTop = 0" type="button" class="button" value="0">0</button>
        <button @click="triesTop = 1" type="button" class="button" value="1">1</button>
        <button @click="triesTop = 2" type="button" class="button" value="2">2</button>
        <button @click="triesTop = 3" type="button" class="button" value="3">3</button>
        <button @click="triesTop = 4" type="button" class="button" value="4">4</button>
        <button @click="triesTop = 5" type="button" class="button" value="5">5</button>
      </div>
    </div>

    <div class="flex flex-col">
      <div class="control-label col-sm-2" for="tries_bonus">Tries to bonus</div>
      <div class="flex flex-row justify-between">
        <input
          v-model="triesBonus"
          class="font-bold border border-black text-center w-8 p-1"
          type="number"
          name="tries_bonus"
          size="3"
        />
        <button @click="triesBonus = 0" type="button" class="button" value="0">0</button>
        <button @click="triesBonus = 1" type="button" class="button" value="1">1</button>
        <button @click="triesBonus = 2" type="button" class="button" value="2">2</button>
        <button @click="triesBonus = 3" type="button" class="button" value="3">3</button>
        <button @click="triesBonus = 4" type="button" class="button" value="4">4</button>
        <button @click="triesBonus = 5" type="button" class="button" value="5">5</button>
      </div>
    </div>
    <div class="mt-5 py-1 flex flex-col">
      <button v-if="showAscentForm" @click="addAscent" :disabled="stageClosed" class="button px-8 py-3 my-1" type="button">
        Add ascent
      </button>
      <button
        @click="() => fetchAscents(comp.id, contid)"
        class="button px-8 py-3 my-1"
        type="button"
      >
        Fetch ascents
      </button>
    </div>
    <div v-if="shownAscents.length > 0">
      <ul class="my-2">
        <li
          v-for="asc in shownAscents"
          :key="asc.id"
          class="my-1 border border-gray-700 mx-4 text-center py-1 px-2 bg-blue-400 rounded-lg"
        >
          <div>
            Route: {{ asc.num }}, Tries top: {{ asc.tries }}, Tries bonus:
            {{ asc.tries_bonus }} {{ asc.sport_points }}
            <button v-if="isStaged" type="button" :disabled="stageClosed" data-test="delete-ascent"
              @click="removeAscent(asc.tickid)" class="font-bold text-red-500">X</button>
            <a v-else @click.prevent="removeAscent(asc.tickid)" class="font-bold text-red-500"
              >X</a
            >
          </div>
        </li>
      </ul>
    </div>
  </form>
</template>
