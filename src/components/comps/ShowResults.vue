<template>
  <!-- A competition with stages answers the staged envelope: only the staged block. -->
  <template v-if="isStaged">
    <div v-if="lastUpdate">
    <small>Last update {{ lastUpdate.format("YYYY-MM-DD HH:mm.ss") }}</small>,
    <small>next reload in {{ secsToReload }}</small>
    </div>
    <staged-results :envelope="envelope" :compid="compid" :point-entry-key="pointEntryKey" :public="props.public" />
  </template>
  <template v-else>
  <!-- If competition is variable points, this works.. -->
  <div v-if="isPointsType && results != null">
    <div>
    <small>Last update {{ lastUpdate.format("YYYY-MM-DD HH:mm.ss") }}</small>,
    <small>next reload in {{ secsToReload }}</small>
    </div>
    Results update automatically, check the countdown. 
    <div  class="w-full" v-for="serie in results" :key="serie.category.id">
      <div class="font-bold my-1">{{ serie.category.nimi }}</div>
      <table width="100%" class="text-gray-500 dark:text-gray-400">
      <thead>
        <tr>
          <th>&nbsp;</th>
          <th>{{ t('results.name')}}</th>
          <th>{{ t('results.team')}}</th>
          <th>{{ t('results.tops')}}</th>
          <th v-if="type == 'checkpoint_points'">{{ t('results.checkpoints')}}</th>
          <th>{{ t('results.points')}}</th>
        </tr>
      </thead>
      <tbody>
          <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-1" v-for="result in sortResults(serie.results)" :key="serie.category.id+'_'+(result.id ?? result.contid)">
            <td class="w-1/12">{{result.standing}}</td>
            <td class="w-4/12">{{ climberName(result) }}</td>
            <td class="w-3/12">{{ result.climber?.team }} </td>
  <!--

            <td class="w-2/12">{{ result.climber.height }} </td>
            <td class="w-2/12">{{ result.climber.apeindex }} </td>
            -->
                    <td class="w-1/12"> {{ result.amountTops }}<span v-if="type == 'fixed_points_best_n' && result.countedTops != null && result.countedTops != result.amountTops"> ({{ result.countedTops }})</span></td>
            <td v-if="type == 'checkpoint_points'" class="w-1/12"> {{ result.amountCheckpoints ?? 0 }}</td>
            <td class="w-1/12">{{ result.points}} </td>
          </tr>
      </tbody>
      </table>
    </div>
  </div>

  <!-- This is for ifsc 2024 bouldering: phased like sport (qualifying/semifinal/final/overall),
       but each result is a boulder tally (amountTops/olympicPoints), not per-route sport_points. -->
  <div v-if="type == 'ifsc_2024_bouldering' && results != null">
    <f7-toolbar tabbar bottom>
      <f7-link tab-link="#tab-ifsc-1" tab-link-active>Qualification</f7-link>
      <f7-link tab-link="#tab-ifsc-2">Semifinal</f7-link>
      <f7-link tab-link="#tab-ifsc-3">Finals</f7-link>
      <f7-link tab-link="#tab-ifsc-4">Overall</f7-link>
    </f7-toolbar>
    <f7-tabs>
      <f7-tab id="tab-ifsc-1" tab-active>
        Qualification
        <div v-if="ifscHasResults(results.qualifying)">
          <div class="w-full" v-for="serie in results.qualifying" :key="serie.category.id">
            <div class="font-bold my-1">{{ serie.category.nimi }}</div>
            <table width="100%" class="text-gray-500 dark:text-gray-400">
              <tbody>
                <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" v-for="result in sortResults(serie.results)" :key="serie.category.id+'_'+(result.climber?.id ?? result._rowKey)">
                  <td class="w-1/12">{{ result.standing }}</td>
                  <td class="w-4/12">{{ climberName(result) }}</td>
                  <td class="w-3/12">{{ result.climber?.team }}</td>
                  <td class="w-2/12">{{ result.amountTops ?? 0 }} tops</td>
                  <td class="w-2/12">{{ fmtPoints(result.olympicPoints) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-else>No qualification results</div>
      </f7-tab>
      <f7-tab id="tab-ifsc-2">
        Semifinals
        <div v-if="ifscHasResults(results.semifinal)">
          <div class="w-full" v-for="serie in results.semifinal" :key="serie.category.id">
            <div class="font-bold my-1">{{ serie.category.nimi }}</div>
            <table width="100%" class="text-gray-500 dark:text-gray-400">
              <tbody>
                <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" v-for="result in sortResults(serie.results)" :key="serie.category.id+'_'+(result.climber?.id ?? result._rowKey)">
                  <td class="w-1/12">{{ result.standing }}</td>
                  <td class="w-4/12">{{ climberName(result) }}</td>
                  <td class="w-3/12">{{ result.climber?.team }}</td>
                  <td class="w-2/12">{{ result.amountTops ?? 0 }} tops</td>
                  <td class="w-2/12">{{ fmtPoints(result.olympicPoints) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-else>No semifinal results</div>
      </f7-tab>
      <f7-tab id="tab-ifsc-3">
        Finals
        <div v-if="ifscHasResults(results.final)">
          <div class="w-full" v-for="serie in results.final" :key="serie.category.id">
            <div class="font-bold my-1">{{ serie.category.nimi }}</div>
            <table width="100%" class="text-gray-500 dark:text-gray-400">
              <tbody>
                <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" v-for="result in sortResults(serie.results)" :key="serie.category.id+'_'+(result.climber?.id ?? result._rowKey)">
                  <td class="w-1/12">{{ result.standing }}</td>
                  <td class="w-4/12">{{ climberName(result) }}</td>
                  <td class="w-3/12">{{ result.climber?.team }}</td>
                  <td class="w-2/12">{{ result.amountTops ?? 0 }} tops</td>
                  <td class="w-2/12">{{ fmtPoints(result.olympicPoints) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-else>No final results</div>
      </f7-tab>
      <f7-tab id="tab-ifsc-4">
        Overall
        <div v-if="ifscHasResults(results.overall)">
          <div class="w-full" v-for="serie in results.overall" :key="serie.category.id">
            <div class="font-bold my-1">{{ serie.category.nimi }}</div>
            <table width="100%" class="text-gray-500 dark:text-gray-400">
              <tbody>
                <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" v-for="result in sortResults(serie.results)" :key="serie.category.id+'_'+(result.climber?.id ?? result._rowKey)">
                  <td class="w-1/12">{{ result.standing }}</td>
                  <td class="w-4/12">{{ climberName(result) }}</td>
                  <td class="w-3/12">{{ result.climber?.team }}</td>
                  <td class="w-2/12">{{ result.amountTops ?? 0 }} tops</td>
                  <td class="w-2/12">{{ fmtPoints(result.olympicPoints) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div v-else>No overall results</div>
      </f7-tab>
    </f7-tabs>
  </div>

  <!-- This is for sport comps -->
  <div v-if="type == 'sport'">
    <f7-toolbar tabbar bottom>
      <f7-link tab-link="#tab-1">Qualification</f7-link>
      <f7-link tab-link="#tab-2">Semifinal</f7-link>
      <f7-link tab-link="#tab-3">Finals</f7-link>
    </f7-toolbar>
    <f7-tabs>
      <f7-tab id="tab-1"  tab-active>
        
        Qualification
          <div v-if="results.qualification != null">
            <div class="w-full" v-for="serie in results.qualification.total" :key="serie.category.id">
              <div class="font-bold my-1">{{ serie.category.nimi }}</div>
              <table width="100%" class="text-gray-500 dark:text-gray-400 ">
                <tbody>
                  <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" v-for="result in sortResults(serie.results) " :key="serie.category.id+'_'+result.id">
                    <td class="w-1/12">{{result.standing}}</td>
                    <td class="w-4/12">{{ result.climber.etunimi }} {{ result.climber.sukunimi }}</td>
                    <td class="w-3/12">{{ result.climber.team }} </td>

                    <td class="w-1/12" v-for="route in result.routes" :key="result.climber.id+'_'+route.id">
                    <span class="font-bold" v-if="route.sport_points==1000">TOP</span>
                    <span v-else>{{route.sport_points}}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div v-else>
            No qualification results
          </div>
        
      </f7-tab>
      <f7-tab id="tab-2" >
        Semifinals
          <div v-if="results.semifinal != null">
            <div class="w-full" v-for="serie in results.semifinal" :key="serie.category.id">
              <div class="font-bold my-1">{{ serie.category.nimi }}</div>
              <table width="100%" class="text-gray-500 dark:text-gray-400 ">
                <tbody>
                  <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" v-for="result in sortResults(serie.results) " :key="serie.category.id+'_'+result.id">
                    <td class="w-1/12">{{result.standing}}</td>
                    <td class="w-4/12">{{ result.climber.etunimi }} {{ result.climber.sukunimi }}</td>
                    <td class="w-3/12">{{ result.climber.team }} </td>
                    <td class="w-1/12">
                    <span class="font-bold" v-if="result.sport_points==1000">TOP</span>
                    <span v-else>{{result.sport_points}}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div v-else>
            No semifinal results
          </div>
        
      
        
      </f7-tab>
      <f7-tab id="tab-3" >
        Finals
        <p>Climbers with 0 result are not shown in the list</p>
          <div v-if="results.final != null">
            <div class="w-full" v-for="serie in results.final" :key="serie.category.id">
              <div class="font-bold my-1">{{ serie.category.nimi }}</div>
              <table width="100%" class="text-gray-500 dark:text-gray-400 ">
                <tbody>
                  <tr class="bg-white border-b dark:bg-gray-800 dark:border-gray-700 px-2" 
                  v-for="(result,idx) in sortResults(serie.results) " 
                  :key="serie.category.id+'_'+result.id">
                    <td class="w-1/12">{{result.standing}}</td>
                    <td class="w-4/12">{{ result.climber.etunimi }} {{ result.climber.sukunimi }}</td>
                    <td class="w-3/12">{{ result.climber.team }} </td>
                    <td class="w-1/12">
                    <span class="font-bold" v-if="result.sport_points==1000">TOP</span>
                    <span v-else>{{result.sport_points}}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div v-else>
            No final results
          </div>
        
      </f7-tab>
    </f7-tabs>
  </div>
  </template>

</template>
<script setup>
import dayjs  from 'dayjs'
import utc from "dayjs/plugin/utc"
import timezone from "dayjs/plugin/timezone"
import {onUnmounted, computed, ref} from 'vue'
import { useI18n } from 'vue-i18n'
import StagedResults from './StagedResults.vue'
import { isStagedEnvelope } from '@helpers/stagedResults.js'
const { t } = useI18n()
dayjs.extend(utc)
dayjs.extend(timezone)


const props = defineProps({
  lastUpdate: Object,
  type: String, 
  results: Object, 
  // The whole results response; a staged envelope switches to <StagedResults>.
  envelope: { type: Object, default: null },
  compid: { type: [Number, String], default: null },
  pointEntryKey: { type: String, default: null },
  // The public comp-key page (PublicCompetitionEntry): staged stage views use the public route.
  public: { type: Boolean, default: false },
})
const isStaged = computed(() => isStagedEnvelope(props.envelope))
const isPointsType = computed(() => ['variable_points', 'checkpoint_points', 'fixed_points_best_n', 'predefined_plus_flashcomp'].includes(props.type))
// Rows from the new scorers may carry only climbername; the older shape has climber.etunimi/sukunimi.
const climberName = (result) => {
  if (result.climber?.etunimi != null) return `${result.climber.etunimi} ${result.climber.sukunimi}`
  return result.climbername ?? ''
}
// _rowKey carries the original map key through the sort so templates always
// have a unique v-for key, even for a row whose climber object is missing
// (eg. a stale/mismatched results payload for the comp's current type).
const sortResults = (keyedResults) =>  Object.keys(keyedResults).map(key => ({...keyedResults[key], _rowKey: key})).sort((a,b) => { return parseInt(a.standing) - parseInt(b.standing)})
// IFSC phase results are keyed by serieid and may be an empty object ({}) rather than [] when nothing has been climbed yet.
const ifscHasResults = (phase) => phase != null && Object.keys(phase).length > 0
// olympicPoints is a running total of fractional deductions (0.1 per failed attempt);
// floating-point subtraction leaves noise like 173.39999999999998.
const fmtPoints = (points) => points == null ? points : Math.round(points * 100) / 100
const reloadInterval = 45

const secsToReload = ref(reloadInterval)
const calcSecsToReload  = () => {
  const now = dayjs().unix()
  const lastUpdate = dayjs(props.lastUpdate).unix()
  const secsFromLastReload =  now - lastUpdate
  secsToReload.value = reloadInterval - secsFromLastReload
  if (secsToReload.value < 0) {
    secsToReload.value = 0
  }
}
const secsToInterval = setInterval(calcSecsToReload,1000)

onUnmounted(() => {
    clearInterval(secsToInterval)
})



</script>