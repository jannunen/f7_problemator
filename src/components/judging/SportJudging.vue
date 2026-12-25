<template>
  <f7-block>
    <h1 class="my-1 font-bold text-xl">Judging sheet - sport climbing</h1>
    <div v-if="stageClosed" data-test="stage-block" role="status" class="my-2 p-2 font-bold bg-red-100 text-red-900 dark:bg-red-900 dark:text-red-100 border border-red-700 rounded-md">
      {{ t('stages.stage_closed') }}
    </div>
    <div class="my-2">
      Start writing any part of the contender name. Or use number in shirt. You can even
      use first letters of first AND last name.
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

    <!--
    <div v-if="selected != null" class="font-bold text-center">
      {{ selected.id }} {{ selected.nimi }}
    </div>
    -->

    <div
      v-if="hits.length > 0"
      class="absoluet m-2 border-2 border-black bg-white w-11/12 h-1/2"
    >
      Choose a contender
      <ul class="">
        <li
          v-for="hit in hits"
          :key="hit.id"
          class="my-1 border border-gray-700 mx-4 text-center py-1 px-2 bg-blue-400"
        >
          <div @click="() => selectContender(hit)">
            {{ hit.nimi }} <small class="self-end">{{ hit.id }}</small>
          </div>
        </li>
        <li class="redButton my-2" @click="clearSearch" > Close </li>
      </ul>
    </div>

    <div class="flex flex-col my-2 " >
      
        <div v-if="comp.problems.length == 0" class="font-bold py-4 px-2 bg-red-400 border border-2 border-red-700 m-1">
          You don't have any routes yet! Go to <strong>routes</strong> and edit route to
          set the route type
        </div>
        <f7-list v-else >

          <f7-list-item
          title="Route"
          smart-select
          :smart-select-params="{closeOnSelect : true, openIn: 'popup', searchbar: true, searchbarPlaceholder: 'Search route'}"
          >
          <select v-model="routeid" name="routeid">
           <option
              v-for="prob in  filteredBySerieCompProblems" 
              :key="prob.id" 
              :value="prob.id"
            >
            {{ prob.pivot.num }}. {{ prob.tag ?? '' }} {{ prob.wallchar ?? '' }} {{ prob.colour?.name ?? '' }} 
           </option>
          </select>
            <!--
            <template #title>
            {{ prob.pivot.num }}. {{ prob.tag ?? '' }} {{ prob.wallchar ?? '' }} {{ prob.colour?.name ?? '' }} 
            </template>
            <template #header>
            max points: {{ prob.pivot.max_points }}, {{ prob.routetype }}, {{ prob.pivot.bound }}
            </template>
            -->
          </f7-list-item>
        </f7-list>
      
    </div>

    
      <label class="font-bold" for="sport_points"
        >Points from route (eg. 5, 5+ or text TOP if top-out)</label
      >
      <div class="flex flex-row justify-center mx-1">
        <f7-input
          class="font-bold border border-gray-500 text-center w-16 p-1 "
          type="text"
          name="sport_points"
          id="sport_points"
          size="5"
          v-model:value="sportPoints"
        />
        <button
          @click="sportPoints = 'TOP'"
          type="button"
          class="border border-black mx-1 bg-blue-400 px-2 py-1 "
        >
          TOP
        </button>
      </div>
      <label class="font-bold my-2" for="timemin">Time</label>
      <div class="flex flex-row my-2 justify-center">
        <div class="mx-1">
          min<br />
          <f7-input
            type="text"
            class="font-bold border border-gray-500 text-center w-16 p-1 "
            name="timemin"
            v-model:value="timemin"
            size="2"
          />
        </div>
        <div class="mx-1">
          secs<br />
          <f7-input
            class="font-bold border border-gray-500 text-center w-16 p-1 "
            type="text"
            name="timesec"
            v-model:value="timesec"
            size="2"
          />
        </div>
        <div class="mx-1">
          OR input time in seconds<br />
          <f7-input
            type="text"
            class="font-bold border border-gray-500 text-center w-16 p-1 "
            name="time_manual"
            v-model:value="time_manual"
            size="4"
          />
        </div>
      </div>
      <div id="timer_started"></div>
      <div id="timer_now"></div>
      <div class="flex flex-row justify-center">
        <button @click="timerStart" class="border border-black mx-1 px-2 py-1 text-sm bg-green-500" type="button" id="timer_start" > Start </button>
        <button @click="timerStop" class="border border-black mx-1 px-2 py-1 text-sm bg-orange-500" type="button" id="timer_stop" > Stop </button>
        <button @click="timerReset" class="border border-black mx-1 px-2 py-1 text-sm bg-red-500" type="button" id="timer_reset" > Reset </button>
      </div>
    
    <br />

    <div class="mt-5 mb-1 py-1 flex flex-col">
      <button @click="addSportAscent" :disabled="stageClosed" class="button px-8 py-3 my-1" type="button"> Add ascent </button>
      <button @click="() => fetchAscents(comp.id)" class="text-blue-400 px-8 py-3 my-1" type="button"> Fetch ascents </button>
    </div>
      <ul v-if="shownAscents.length > 0" class="my-2">
        <li
          v-for="asc in shownAscents"
          :key="asc.id"
          class="my-1 border border-gray-700 mx-4 text-center py-1 px-2 bg-blue-400 rounded-lg"
        >
          <div>
            Route {{ asc.num }}: Points {{ asc.sport_points }},
            {{ asc.sport_timer_secs }} secs
            <button v-if="isStaged" type="button" :disabled="stageClosed" data-test="delete-ascent"
              @click="removeAscent(asc.tickid)" class="font-bold text-red-500">X</button>
            <a v-else @click.prevent="removeAscent(asc.tickid)" class="font-bold text-red-500"
              >X</a
            >
          </div>
        </li>
      </ul>
      <div v-else class="text-center">No ascents fetched</div>
    
  </f7-block>
</template>
<script setup>
import { useI18n } from 'vue-i18n'
import useDebouncedRef, { debounce } from '@helpers/debouncedRef.js'
import { toaster, alert } from '@js/helpers/notifications.js'
import { computed, onMounted, ref, watch } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys.js'
import api from '@js/api.js';
import { mutations } from '@js/mutations.js'
import { stageEntrants, ascentsOfStage, stageRefusal, refusalMessageKey, refusalMessageParams, sportRoutesFor, stageSwitchReset, judgingResponseStillApplies } from '@helpers/compStages.js'
const { t } = useI18n()
const { mutateAsync: removeJudgeAscentMutate } = useMutation(mutations.removeJudgeAscent())
const clearSearch= () => {
 search.value = ''
 hits.value = [] 
}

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

const filteredBySerieCompProblems = computed(() => {
    // Filter by serie. Because certain routes are only for certain series and therefore for
    // certain climbers.
    const climber = selected.value
    // With stages: the stage's routes open to the contender's category there
    // (a route bound to no category is open to all).
    if (isStaged.value) {
        return sportRoutesFor(props.comp, props.stages, props.stageId, climber)
    }
    if (climber == null ) {
        return props.comp.problems
    }
    return props.comp.problems.filter(x => {
        if (x.pivot == null) {
            return true
        }
        return x.pivot.bind_to_category == climber.serieid 
    })
})
// Shown rows: with stages only the chosen stage's (each row's stage_id).
const shownAscents = computed(() => (isStaged.value ? ascentsOfStage(ascents.value, props.stages, props.stageId) : ascents.value))

const removeAscent = (tickid) => {
  if (props.stageClosed) return
  const payload = {
    compid : props.comp.id,
    tickid
  }
  if (isStaged.value) {
    return removeJudgeAscentMutate(payload)
      .then(() => fetchAscents(props.comp.id))
      .catch((err) => {
        if (handledAsStageRefusal(err)) return
        toaster(t('comps.delete_failed'))
        console.log(err)
      })
  }
  api.removeCompAscent(payload)
  .then((ret) => {
      fetchAscents(props.comp.id)
  })
}
const fetchAscents = (compid ) => {
  const payload = {
    compid ,
    contenderid  : contid.value
  }
    api.fetchCompAscents(payload)
    .then((data) => {
      ascents.value = data
    })
}
const apiurl = 'https://www.problemator.fi'
const selected = ref(null)
const search = ref('')
const addSportAscent = () => {
  if (props.stageClosed) return
  if (isNaN(parseInt(contid.value))) {
    alert('Cannot add without contender id')
    return
  }
  if (routeid.value == null) {
    alert('Cannot add without route id(s)')
    return
  }
  // Just send sport_timer_secs
  let sportTimerSecs = 0
  
  if (!isNaN(time_manual.value) && time_manual.value != "" && time_manual.value != 0) {
    sportTimerSecs = parseInt(time_manual.value)
  } else {
    sportTimerSecs = (parseInt(timemin.value) * 60) + parseInt(timesec.value)
  }
  const params = {
    contender: contid.value,
    problemid: [routeid.value],
    sport_points: sportPoints.value,
    sport_timer_secs : sportTimerSecs,
    comp_id: props.comp.id,
  }

  // The chosen stage/contender are captured now: if either changed by the
  // time this resolves, the response is another context's and must not be shown.
  const requested = { stageId: props.stageId, contid: contid.value }
    api.addCompAscent(params)
    .then((ret) => {
      if (!judgingResponseStillApplies(requested, { stageId: props.stageId, contid: contid.value })) return
      ascents.value = ret.ascents
      sportPoints.value = null
      time_manual.value = null
      timemin.value = null
      timesec.value = null

    })
    .catch((err) => {
      if (handledAsStageRefusal(err)) return
      if (isStaged.value) {
        toaster(err?.response?.data?.message || t('judging.add_failed'))
        return
      }
      alert(err)
    })
}

let t2 = null
var saveTime = (time, type) => {
  // Save timer start also to db... In case of login craziness.
  const act = 'sport_timer_' + type
  const opt = {
    contender: contid.value,
    routeid: routeid.value,
    frm_compid: props.comp.id,
    act: act,
    time: time,
  }
  localStorage.setItem(type, JSON.stringify(opt))
}

const climberTimer = () => {
  showTime(start.value)
  t2 = setTimeout(climberTimer, 1000)
}

const showTime = (start) => {
  var now = new Date()
  var time = now.getTime()

  const totalSecs = (time - start) / 1000
  const mins = Math.floor(totalSecs / 60)
  const secs = Math.round(totalSecs % 60)
  timemin.value = mins
  timesec.value = secs
}

const timerStart = () => {
  var now = new Date()
  var time = now.getTime()
  start.value = time
  saveTime(start.value, 'start')
  t2 = setTimeout(climberTimer, 1000)
}

const timerStop = () => {
  clearTimeout(t)
  // Save stop time.
  var now = new Date()
  var time = now.getTime()
  stop.value = time
  saveTime(stop.value, 'stop')
  timerReset(false)
}

const timerReset = (clearTime = true) => {
  start.value = 0
  stop.value = 0
  localStorage.removeItem('start')
  localStorage.removeItem('stop')
  localStorage.removeItem('reset')
  clearTimeout(t2)
  if (clearTime) {
    timemin.value = ''
    timesec.value = ''
  }
}

const ascents = ref([])
const start = ref(null)
const timesec = ref('')
const time_manual = ref('')
const timemin = ref('')
const routeid = ref(null)
const sportPoints = ref(0)
const contid = ref(null)
const timeSecs = ref(0)
const hits = ref([])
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
    const payload = {
      compid : props.comp.id,
      term : search.value,
    }
    api.findContenderInComp(payload)
    .then((data) => {
      // With stages: only the chosen stage's entrants.
      hits.value = isStaged.value ? stageEntrants(props.comp, props.stageId, data) : data
    })
}, 200)

// Another stage: its routes are other routes, and a contender who is not
// among its entrants is no longer the one being judged.
watch(() => props.stageId, (now, before) => {
  if (!isStaged.value || String(now) === String(before)) return
  const reset = stageSwitchReset(props.comp, now, { contid: contid.value, selected: selected.value })
  if (reset.clearRoutes) routeid.value = null
  hits.value = []
  if (reset.clearContender) clearContender()
})
</script>
