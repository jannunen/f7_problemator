<template>
  <div class="cip" data-test="casual-invite-picker">
    <div v-if="isError" class="p-banner p-banner--error cip__state" role="alert">
      <span class="material-icons p-banner__icon" aria-hidden="true">error_outline</span>
      <div class="p-banner__content">{{ t('casual.invitable_failed') }}</div>
      <button type="button" class="p-btn p-btn--ghost p-btn--sm" @click="refetch()">{{ t('global.retry') }}</button>
    </div>

    <div v-else-if="isPending" class="cip__loading" aria-busy="true">
      <span class="sr-only">{{ t('global.loading') }}</span>
      <div v-for="i in 3" :key="i" class="p-skeleton p-skeleton--text"></div>
    </div>

    <p v-else-if="people.length === 0" class="cip__empty" data-test="casual-invite-none">{{ t('casual.no_follows') }}</p>

    <template v-else>
      <input
        v-if="people.length > 8"
        v-model="search"
        type="search"
        class="p-input cip__search"
        :placeholder="t('casual.invite_search')"
        :aria-label="t('casual.invite_search')"
        autocomplete="off"
      />
      <ul class="cip__list">
        <li v-for="person in shown" :key="person.id">
          <label class="cip__item" :class="{ 'cip__item--locked': isLocked(person.id) }">
            <input
              type="checkbox"
              class="cip__check"
              :checked="isLocked(person.id) || modelValue.includes(person.id)"
              :disabled="isLocked(person.id)"
              @change="toggle(person.id)"
            />
            <span class="cip__name">{{ person.name }}</span>
            <span class="cip__tie">{{ isLocked(person.id) ? t('casual.already_invited') : tie(person) }}</span>
          </label>
        </li>
      </ul>
      <p v-if="shown.length === 0" class="cip__empty">{{ t('casual.invite_no_match') }}</p>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { queries } from '@js/queryKeys.js'

/**
 * Pick people to invite from the climber's follow graph. v-model is the list
 * of picked climber ids; `locked` ids (already invited) show as ticked and
 * cannot be unticked, since an invite cannot be taken back here.
 */
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  locked: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])
const { t } = useI18n()

const { data, isPending, isError, refetch } = useQuery(queries.casualInvitable())
const people = computed(() => data.value ?? [])

const search = ref('')
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  return q ? people.value.filter((p) => p.name.toLowerCase().includes(q)) : people.value
})

const isLocked = (id) => props.locked.map(Number).includes(Number(id))
const toggle = (id) => {
  const next = props.modelValue.includes(id) ? props.modelValue.filter((x) => x !== id) : [...props.modelValue, id]
  emit('update:modelValue', next)
}
const tie = (person) => {
  if (person.i_follow && person.follows_me) return t('casual.tie_mutual')
  return person.i_follow ? t('casual.tie_you_follow') : t('casual.tie_follows_you')
}
</script>

<style scoped>
.cip__state { align-items: center; }
.cip__loading { display: flex; flex-direction: column; gap: 0.5rem; }
.cip__empty {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--p-text-muted);
}
.cip__search { margin-bottom: 0.5rem; }
.cip__list {
  max-height: 18rem;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--p-border-light);
  border-radius: var(--p-radius);
}
.cip__list li + li { border-top: 1px solid var(--p-border-light); }
.cip__item {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  cursor: pointer;
}
.cip__item--locked { cursor: default; opacity: 0.7; }
.cip__check {
  flex-shrink: 0;
  width: 1.125rem;
  height: 1.125rem;
  accent-color: var(--p-accent);
}
.cip__name {
  flex: 1;
  min-width: 0;
  font-size: 0.92rem;
  color: var(--p-text);
  overflow-wrap: anywhere;
}
.cip__tie {
  flex-shrink: 0;
  font-size: 0.75rem;
  color: var(--p-text-dim);
}
</style>
