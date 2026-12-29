<template>
  <f7-page>
    <f7-navbar>
      <f7-nav-left><f7-link back>{{ t('global.back') }}</f7-link></f7-nav-left>
      <f7-nav-title>{{ t('casual.create_title') }}</f7-nav-title>
    </f7-navbar>

    <form class="ccf" novalidate data-test="casual-create-form" @submit.prevent="submit">
      <p class="ccf__intro">{{ t('casual.create_intro') }}</p>

      <div v-if="limitDate" class="p-banner p-banner--warning ccf__banner" data-test="casual-create-limit">
        <span class="material-icons p-banner__icon" aria-hidden="true">schedule</span>
        <div class="p-banner__content">{{ t('casual.next_create_at', { date: limitDate }) }}</div>
      </div>

      <label class="ccf__field">
        <span class="ccf__label">{{ t('casual.name') }}</span>
        <input v-model="form.name" class="p-input" maxlength="255" :placeholder="t('casual.name_placeholder')" data-test="casual-name" />
        <span v-if="has('name_required')" class="ccf__error">{{ t('casual.err_name_required') }}</span>
      </label>

      <fieldset class="ccf__field">
        <legend class="ccf__label">{{ t('casual.gyms') }}</legend>
        <p class="ccf__hint">{{ t('casual.gyms_hint') }}</p>
        <ul v-if="pickedGyms.length" class="ccf__chips">
          <li v-for="gym in pickedGyms" :key="gym.id" class="p-chip p-chip--active ccf__chip">
            {{ gym.name }}
            <button type="button" class="ccf__chip-x" :aria-label="t('casual.remove_gym', { name: gym.name })" @click="removeGym(gym.id)">
              <i class="material-icons" aria-hidden="true">close</i>
            </button>
          </li>
        </ul>
        <input v-model="gymSearch" type="search" class="p-input" :placeholder="t('casual.gym_search')" :aria-label="t('casual.gym_search')" autocomplete="off" />
        <ul v-if="gymMatches.length" class="ccf__matches">
          <li v-for="gym in gymMatches" :key="gym.id">
            <button type="button" class="ccf__match" @click="addGym(gym.id)">
              <i class="material-icons" aria-hidden="true">add</i>{{ gym.name }}
            </button>
          </li>
        </ul>
        <span v-if="has('gyms_required')" class="ccf__error">{{ t('casual.err_gyms_required') }}</span>
      </fieldset>

      <div class="ccf__row">
        <label class="ccf__field">
          <span class="ccf__label">{{ t('casual.starts') }}</span>
          <input v-model="form.start" type="datetime-local" class="p-input" />
        </label>
        <label class="ccf__field">
          <span class="ccf__label">{{ t('casual.ends') }}</span>
          <input v-model="form.end" type="datetime-local" class="p-input" />
        </label>
      </div>
      <span v-if="has('dates_required')" class="ccf__error">{{ t('casual.err_dates_required') }}</span>
      <span v-if="has('end_before_start')" class="ccf__error">{{ t('casual.err_end_before_start') }}</span>

      <fieldset class="ccf__field">
        <legend class="ccf__label">{{ t('casual.who_can_join') }}</legend>
        <div class="p-toggle-group" role="radiogroup">
          <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.joinMode === 'open' }" :aria-checked="form.joinMode === 'open'" @click="form.joinMode = 'open'">{{ t('casual.join_open') }}</button>
          <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.joinMode === 'invite' }" :aria-checked="form.joinMode === 'invite'" @click="form.joinMode = 'invite'">{{ t('casual.join_invite') }}</button>
        </div>
      </fieldset>

      <fieldset class="ccf__field">
        <legend class="ccf__label">{{ form.joinMode === 'invite' ? t('casual.invite') : t('casual.invite_optional') }}</legend>
        <p class="ccf__hint">{{ form.joinMode === 'invite' ? t('casual.invite_required_hint') : t('casual.invite_optional_hint') }}</p>
        <casual-invite-picker v-model="form.invitees" />
        <span v-if="has('invitees_required')" class="ccf__error">{{ t('casual.err_invitees_required') }}</span>
      </fieldset>

      <fieldset class="ccf__field">
        <legend class="ccf__label">{{ t('casual.scoring') }}</legend>
        <div class="p-toggle-group" role="radiogroup">
          <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.scoring === 'existing' }" :aria-checked="form.scoring === 'existing'" @click="form.scoring = 'existing'">{{ t('casual.scoring_points') }}</button>
          <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.scoring === 'elcap' }" :aria-checked="form.scoring === 'elcap'" @click="form.scoring = 'elcap'">{{ t('casual.scoring_most') }}</button>
          <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.scoring === 'grade_points' }" :aria-checked="form.scoring === 'grade_points'" @click="form.scoring = 'grade_points'">{{ t('casual.scoring_grade') }}</button>
        </div>
        <p class="ccf__hint ccf__hint--after">{{ t(scoringExplained.key, scoringExplained.params) }}</p>
        <div v-if="form.scoring === 'grade_points'" class="ccf__row ccf__row--top">
          <label class="ccf__field">
            <span class="ccf__label">{{ t('casual.flash_bonus') }}</span>
            <span class="ccf__inline">
              <span class="ccf__affix" aria-hidden="true">×</span>
              <!-- Text, not number: a number field may drop "1,5" under a page language that writes 1.5. -->
              <input v-model="form.flashMultiplier" type="text" inputmode="decimal" autocomplete="off" class="p-input ccf__short" data-test="casual-flash-multiplier" />
            </span>
            <span v-if="has('flash_multiplier_invalid')" class="ccf__error">{{ t('casual.err_flash_multiplier_invalid') }}</span>
          </label>
          <div class="ccf__field">
            <label class="ccf__label" for="ccf-best-n">{{ t('casual.best_n') }}</label>
            <span class="ccf__inline">
              <input id="ccf-best-n" v-model="form.bestN" type="number" inputmode="numeric" min="1" max="100" step="1" class="p-input ccf__short" :disabled="form.everyTop" data-test="casual-best-n" />
              <span class="ccf__affix">{{ t('casual.best_n_routes') }}</span>
            </span>
            <label class="ccf__check">
              <input v-model="form.everyTop" type="checkbox" data-test="casual-every-top" />
              <span>{{ t('casual.every_top') }}</span>
            </label>
            <span v-if="has('best_n_invalid')" class="ccf__error">{{ t('casual.err_best_n_invalid') }}</span>
          </div>
        </div>

        <template v-if="form.scoring === 'elcap'">
          <span class="ccf__label">{{ t('casual.count_over') }}</span>
          <div class="p-toggle-group" role="radiogroup">
            <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.elcapMode === 'window' }" :aria-checked="form.elcapMode === 'window'" @click="form.elcapMode = 'window'">{{ t('casual.count_window') }}</button>
            <button type="button" role="radio" class="p-toggle-group__btn" :class="{ 'p-toggle-group__btn--active': form.elcapMode === 'day' }" :aria-checked="form.elcapMode === 'day'" @click="form.elcapMode = 'day'">{{ t('casual.count_day') }}</button>
          </div>
          <label class="ccf__field ccf__field--tight">
            <span class="ccf__label">{{ t('casual.threshold') }}</span>
            <input v-model="form.threshold" type="number" inputmode="numeric" min="1" step="1" class="p-input ccf__short" />
            <span v-if="has('threshold_invalid')" class="ccf__error">{{ t('casual.err_threshold_invalid') }}</span>
          </label>
        </template>
      </fieldset>

      <fieldset class="ccf__field">
        <legend class="ccf__label">{{ t('casual.grades') }}</legend>
        <p class="ccf__hint">{{ t('casual.grades_hint') }}</p>
        <div class="ccf__row">
          <label class="ccf__field">
            <span class="ccf__sublabel">{{ t('casual.grade_min') }}</span>
            <select v-model="form.gradeMin" class="p-select" data-test="casual-grade-min">
              <option :value="null">{{ t('casual.grade_any') }}</option>
              <option v-for="grade in rangeGrades" :key="grade.id" :value="grade.id">{{ grade.name }}</option>
            </select>
          </label>
          <label class="ccf__field">
            <span class="ccf__sublabel">{{ t('casual.grade_max') }}</span>
            <select v-model="form.gradeMax" class="p-select" data-test="casual-grade-max">
              <option :value="null">{{ t('casual.grade_any') }}</option>
              <option v-for="grade in rangeGrades" :key="grade.id" :value="grade.id">{{ grade.name }}</option>
            </select>
          </label>
        </div>
        <span v-if="has('grade_range_invalid')" class="ccf__error">{{ t('casual.err_grade_range_invalid') }}</span>
      </fieldset>
      <div v-if="create.isError.value" class="p-banner p-banner--error ccf__banner" role="alert" data-test="casual-create-error">
        <span class="material-icons p-banner__icon" aria-hidden="true">error_outline</span>
        <div class="p-banner__content">{{ t(casualCreateError(create.error.value)) }}</div>
      </div>

      <button type="submit" class="p-btn p-btn--primary p-btn--block" :disabled="create.isPending.value || !!limitDate" data-test="casual-create-submit">
        {{ create.isPending.value ? t('casual.creating') : t('casual.submit') }}
      </button>
    </form>
  </f7-page>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMutation, useQuery } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import { queries } from '@js/queryKeys.js'
import { mutations } from '@js/mutations.js'
import { useGymStore } from '@js/stores/gym.store.js'
import { toLocalTime } from '@js/helpers/component.helpers'
import { useProfileGrades } from '@js/useProfileSlice.js'
import { buildCasualCompRequest, casualCreateError } from '@helpers/casualComps.js'
import CasualInvitePicker from '@components/comps/CasualInvitePicker.vue'

const props = defineProps({
  f7router: Object,
})
const { t } = useI18n()
const gymStore = useGymStore()

// From the next full hour, for a week: the usual "this week at the gym".
const INPUT_FORMAT = 'YYYY-MM-DDTHH:mm'
const start = dayjs().add(1, 'hour').startOf('hour')
const form = reactive({
  name: '',
  gymids: gymStore.gymid ? [Number(gymStore.gymid)] : [],
  start: start.format(INPUT_FORMAT),
  end: start.add(7, 'day').format(INPUT_FORMAT),
  joinMode: 'open',
  scoring: 'existing',
  elcapMode: 'window',
  threshold: '',
  // Points by grade: flash bonus, how many best tops count (or every top).
  flashMultiplier: '1.2',
  bestN: '10',
  everyTop: false,
  // The grade range, for every format: grade ids, null for no limit.
  gradeMin: null,
  gradeMax: null,
  invitees: [],
})

const { data: gyms } = useQuery({ ...queries.gyms(), select: (data) => data.gyms, placeholderData: { gyms: [] } })
const gymById = computed(() => new Map((gyms.value ?? []).map((g) => [Number(g.id), g])))
const pickedGyms = computed(() => form.gymids.map((id) => gymById.value.get(id) ?? { id, name: `#${id}` }))
const gymSearch = ref('')
const gymMatches = computed(() => {
  const q = gymSearch.value.trim().toLowerCase()
  if (q.length < 2) return []
  return (gyms.value ?? []).filter((g) => !form.gymids.includes(Number(g.id)) && g.name?.toLowerCase().includes(q)).slice(0, 8)
})
const addGym = (id) => {
  form.gymids = [...form.gymids, Number(id)]
  gymSearch.value = ''
}
const removeGym = (id) => {
  form.gymids = form.gymids.filter((x) => x !== id)
}

// The one-a-month limit: say so before the form is filled in, not after.
const { data: mine } = useQuery(queries.casualComps())
const limitDate = computed(() => (mine.value?.can_create === false && mine.value.next_create_at ? toLocalTime(mine.value.next_create_at, 'DD.MM.YYYY') : null))

const scoringExplained = computed(() => {
  if (form.scoring === 'grade_points') {
    const multiplier = form.flashMultiplier === '' ? '1.2' : form.flashMultiplier
    if (form.everyTop) return { key: 'casual.scoring_grade_every_explained', params: { multiplier } }
    return { key: 'casual.scoring_grade_explained', params: { multiplier, n: form.bestN === '' ? '10' : form.bestN } }
  }
  if (form.scoring !== 'elcap') return { key: 'casual.scoring_points_explained', params: {} }
  return { key: form.elcapMode === 'day' ? 'casual.scoring_best_day_explained' : 'casual.scoring_most_explained', params: {} }
})

// The grade scale is the same in every gym; routes with no real grade (project, score 0)
// can't be in a range, so they are not offered. Easiest first.
const grades = useProfileGrades(computed(() => form.gymids[0] ?? gymStore.gymid))
const rangeGrades = computed(() =>
  (grades.value ?? [])
    .filter((g) => Number(g.score) > 0)
    .map((g) => ({ id: Number(g.id), name: g.name, score: Number(g.score) }))
    .sort((a, b) => a.score - b.score)
)

const errors = ref([])
const has = (key) => errors.value.includes(key)
const create = useMutation(mutations.createCasualComp())
const submit = () => {
  const { payload, errors: found } = buildCasualCompRequest(form, rangeGrades.value)
  errors.value = found
  if (!payload) return
  create.mutate(payload, {
    // Straight to the new competition, in place of this form: back then
    // returns to the list, not to a form for a competition that exists.
    onSuccess: (comp) => props.f7router?.navigate(`/competitions/${comp.id}`, { reloadCurrent: true }),
  })
}
</script>

<style scoped>
.ccf {
  display: flex;
  flex-direction: column;
  gap: 1.125rem;
  max-width: 42rem;
  margin: 0 auto;
  padding: 0.75rem 1rem 2rem;
}
.ccf__intro {
  margin: 0;
  font-size: 0.88rem;
  line-height: 1.5;
  color: var(--p-text-secondary);
}
.ccf__banner { align-items: center; }
.ccf__field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.ccf__field--tight { margin-top: 0.75rem; }
.ccf__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}
@media (max-width: 22rem) {
  .ccf__row { grid-template-columns: 1fr; }
}
.ccf__label {
  padding: 0;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--p-text-muted);
}
.ccf__hint {
  margin: 0;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--p-text-dim);
}
.ccf__hint--after { margin-top: 0.375rem; }
.ccf__error {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--p-danger, #f87171);
}
.ccf__short { max-width: 8rem; }
.ccf__row--top { align-items: start; margin-top: 0.75rem; }
.ccf__sublabel {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--p-text-secondary);
}
.ccf__inline {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.ccf__affix {
  font-size: 0.92rem;
  color: var(--p-text-secondary);
}
.ccf__check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  font-size: 0.88rem;
  color: var(--p-text);
}
.ccf__check input {
  width: 1.125rem;
  height: 1.125rem;
  accent-color: var(--p-accent);
}
.ccf__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.ccf__chip { gap: 0.25rem; padding-right: 0.375rem; }
.ccf__chip-x {
  display: inline-flex;
  padding: 0.125rem;
  border: 0;
  background: none;
  color: inherit;
}
.ccf__chip-x .material-icons { font-size: 1rem; }
.ccf__matches {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--p-border-light);
  border-radius: var(--p-radius);
}
.ccf__matches li + li { border-top: 1px solid var(--p-border-light); }
.ccf__match {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  border: 0;
  background: none;
  color: var(--p-text);
  font-size: 0.92rem;
  text-align: left;
}
.ccf__match .material-icons { font-size: 1.125rem; color: var(--p-accent); }
</style>
