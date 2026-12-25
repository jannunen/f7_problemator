<template>
  <div v-if="stages && stages.length >= 2" class="stage-chips flex flex-wrap gap-2 my-2" role="group" :aria-label="t('stages.stage')" data-test="stage-chips">
    <button
      v-for="s in stages"
      :key="s.id"
      type="button"
      class="px-3 py-1 rounded-full border text-sm"
      :class="isChosen(s) ? 'font-bold bg-gray-200 text-gray-900 dark:bg-gray-600 dark:text-white' : ''"
      :aria-pressed="isChosen(s) ? 'true' : 'false'"
      @click="selectEmit(emit, s)"
    >{{ label(s) }}</button>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'
import { selectEmit } from '@helpers/compStages.js'

const props = defineProps({
  stages: { type: Array, default: () => [] },
  modelValue: { type: [Number, String], default: null },
})
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()

const isChosen = (s) => props.modelValue !== null && String(s.id) === String(props.modelValue)
const label = (s) => (s.status === 'locked' ? `${s.name} (${t('stages.closed')})` : s.name)
</script>
