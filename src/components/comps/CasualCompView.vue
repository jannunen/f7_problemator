<template>
  <div class="cc" data-test="casual-comp">
    <header class="cc__head">
      <h1 class="cc__name">{{ comp.name }}</h1>
      <div class="cc__facts">
        <span class="cc__fact cc__fact--strong">{{ toLocalTime(comp.timespan_start) }} – {{ toLocalTime(comp.timespan_end) }}</span>
        <span v-if="gymNames" class="cc__fact"><i class="material-icons" aria-hidden="true">place</i>{{ gymNames }}</span>
        <span v-if="comp.creator_name" class="cc__fact">{{ comp.is_creator ? t('casual.made_by_you') : t('casual.made_by', { name: comp.creator_name }) }}</span>
      </div>
      <span class="cc__status" :class="'cc__status--' + status" data-test="casual-status">{{ statusText }}</span>
    </header>

    <div v-if="joinState === 'restricted'" class="p-banner p-banner--info" data-test="casual-restricted">
      <span class="material-icons p-banner__icon" aria-hidden="true">lock</span>
      <div class="p-banner__content">
        {{ comp.creator_name ? t('casual.invite_only', { name: comp.creator_name }) : t('casual.invite_only_noname') }}
      </div>
    </div>

    <template v-else>
      <section class="cc__section">
        <p class="cc__scoring">{{ t(scoring.key, { multiplier: scoring.flashMultiplier, n: scoring.bestN }) }}</p>
        <p v-if="scoring.threshold" class="cc__scoring">{{ t('casual.threshold_shown', { n: scoring.threshold }) }}</p>
        <p v-if="gradeRange" class="cc__scoring" data-test="casual-grade-range">{{ t(gradeRange.key, gradeRange.params) }}</p>
        <p v-if="usesTries(comp)" class="cc__scoring" data-test="casual-tries-count">{{ t('casual.tries_count') }}</p>
      </section>

      <section v-if="joinState === 'can_join'" class="cc__section">
        <p class="cc__how">{{ t('casual.how_it_works') }}</p>
        <button
          type="button"
          class="p-btn p-btn--primary p-btn--block"
          :disabled="join.isPending.value"
          data-test="casual-join"
          @click="join.mutate(comp.id)"
        >
          {{ join.isPending.value ? t('casual.joining') : t('casual.join') }}
        </button>
        <div v-if="join.isError.value" class="p-banner p-banner--error cc__error" role="alert" data-test="casual-join-error">
          <span class="material-icons p-banner__icon" aria-hidden="true">error_outline</span>
          <div class="p-banner__content">{{ joinErrorText }}</div>
        </div>
      </section>

      <section v-else class="cc__section" data-test="casual-joined">
        <span class="cc__in"><i class="material-icons" aria-hidden="true">check_circle</i>{{ t('casual.you_are_in') }}</span>
        <p class="cc__how">{{ t('casual.how_it_works') }}</p>
      </section>

      <section v-if="comp.share_url" class="cc__section cc__share" data-test="casual-share">
        <h2 class="cc__label">{{ t('casual.share_title') }}</h2>
        <p class="cc__hint">{{ comp.join_mode === 'invite' ? t('casual.share_hint_invite') : t('casual.share_hint_open') }}</p>
        <input class="p-input cc__link" :value="comp.share_url" readonly :aria-label="t('casual.share_title')" @focus="$event.target.select()" />
        <div class="cc__actions">
          <button v-if="canShare" type="button" class="p-btn p-btn--sm" @click="share">
            <i class="material-icons" aria-hidden="true">ios_share</i>{{ t('casual.share') }}
          </button>
          <button type="button" class="p-btn p-btn--ghost p-btn--sm" @click="copy">
            <i class="material-icons" aria-hidden="true">content_copy</i>{{ copied ? t('casual.link_copied') : t('casual.copy_link') }}
          </button>
          <button v-if="comp.share_qr" type="button" class="p-btn p-btn--ghost p-btn--sm" @click="qrOpen = !qrOpen">
            <i class="material-icons" aria-hidden="true">qr_code_2</i>{{ qrOpen ? t('casual.hide_qr') : t('casual.show_qr') }}
          </button>
        </div>
        <img v-if="qrOpen" :src="comp.share_qr" :alt="t('casual.qr_alt')" class="cc__qr" data-test="casual-qr" />
      </section>

      <section v-if="comp.is_creator" class="cc__section" data-test="casual-invite-more">
        <button v-if="!inviteOpen" type="button" class="p-btn p-btn--ghost p-btn--sm" @click="inviteOpen = true">
          <i class="material-icons" aria-hidden="true">person_add</i>{{ t('casual.invite_more') }}
        </button>
        <template v-else>
          <h2 class="cc__label">{{ t('casual.invite_more') }}</h2>
          <casual-invite-picker v-model="picked" :locked="comp.invitee_ids ?? []" />
          <div class="cc__actions">
            <button
              type="button"
              class="p-btn p-btn--primary p-btn--sm"
              :disabled="picked.length === 0 || invite.isPending.value"
              @click="sendInvites"
            >
              {{ t('casual.invite_send', { n: picked.length }, picked.length) }}
            </button>
            <button type="button" class="p-btn p-btn--ghost p-btn--sm" @click="closeInvites">{{ t('global.cancel') }}</button>
          </div>
          <p v-if="invite.isError.value" class="cc__hint cc__hint--error" role="alert">{{ t('casual.invite_failed') }}</p>
        </template>
        <p v-if="invitedNote" class="cc__hint" role="status">{{ invitedNote }}</p>
      </section>

      <casual-leaderboard :comp="comp" />
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMutation } from '@tanstack/vue-query'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { mutations } from '@js/mutations.js'
import { toLocalTime } from '@js/helpers/component.helpers'
import { casualJoinState, casualStatus, gradeRangeLabel, scoringSummary, usesTries } from '@helpers/casualComps.js'
import CasualLeaderboard from './CasualLeaderboard.vue'
import CasualInvitePicker from './CasualInvitePicker.vue'

dayjs.extend(utc)

const props = defineProps({
  comp: { type: Object, required: true },
})
const { t } = useI18n()

const gymNames = computed(() => (props.comp.gyms ?? []).map((g) => g.name).join(', '))
const status = computed(() => casualStatus(props.comp))
const statusText = computed(() => {
  if (status.value === 'running') return t('casual.status_running', { date: toLocalTime(props.comp.timespan_end) })
  if (status.value === 'upcoming') return t('casual.status_upcoming', { date: toLocalTime(props.comp.timespan_start) })
  return t('casual.status_ended', { date: toLocalTime(props.comp.timespan_end) })
})
const joinState = computed(() => casualJoinState(props.comp))
const scoring = computed(() => scoringSummary(props.comp))
const gradeRange = computed(() => gradeRangeLabel(props.comp))

const join = useMutation(mutations.joinCasualComp())
const joinErrorText = computed(() =>
  join.error.value?.response?.status === 403 ? t('casual.invite_only_noname') : t('casual.join_failed')
)

// Sharing: the system share sheet where there is one, the clipboard otherwise,
// and the link itself in a field that selects on tap if both fail.
const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
const copied = ref(false)
const qrOpen = ref(false)
const share = async () => {
  try {
    await navigator.share({ title: props.comp.name, text: t('casual.share_text', { name: props.comp.name }), url: props.comp.share_url })
  } catch {
    // Dismissing the sheet rejects too; nothing to report.
  }
}
const copy = async () => {
  try {
    await navigator.clipboard.writeText(props.comp.share_url)
    copied.value = true
    setTimeout(() => { copied.value = false }, 2500)
  } catch {
    copied.value = false
  }
}

const inviteOpen = ref(false)
const picked = ref([])
const invitedNote = ref('')
const invite = useMutation(mutations.addCasualInvites())
const sendInvites = () => {
  const count = picked.value.length
  invite.mutate({ compid: props.comp.id, invitees: picked.value }, {
    onSuccess: () => {
      invitedNote.value = t('casual.invited_done', { n: count }, count)
      picked.value = []
      inviteOpen.value = false
    },
  })
}
const closeInvites = () => {
  picked.value = []
  inviteOpen.value = false
}
</script>

<style scoped>
.cc {
  max-width: 44rem;
  margin: 0 auto;
  padding: 0 0 1.5rem;
}
.cc__head { margin-bottom: 1rem; }
.cc__name {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
  line-height: 1.2;
  color: var(--p-text);
  overflow-wrap: anywhere;
}
.cc__facts {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-top: 0.45rem;
}
.cc__fact {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.82rem;
  color: var(--p-text-muted);
}
.cc__fact .material-icons { font-size: 1rem; color: var(--p-text-dim); }
.cc__fact--strong {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--p-text);
}
.cc__status {
  display: inline-block;
  margin-top: 0.6rem;
  padding: 0.125rem 0.625rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  border: 1px solid var(--p-border-light);
  color: var(--p-text-muted);
}
.cc__status--running {
  border-color: rgba(59, 178, 115, 0.45);
  color: var(--p-success);
}
.cc__section { margin-top: 1.25rem; }
.cc__label {
  margin: 0 0 0.375rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--p-text-muted);
}
.cc__scoring,
.cc__how {
  margin: 0 0 0.5rem;
  font-size: 0.88rem;
  line-height: 1.5;
  color: var(--p-text-secondary);
}
.cc__in {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  margin-bottom: 0.375rem;
  font-weight: 600;
  color: var(--p-success);
}
.cc__in .material-icons { font-size: 1.125rem; }
.cc__error { margin-top: 0.75rem; }
.cc__hint {
  margin: 0 0 0.5rem;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--p-text-dim);
}
.cc__hint--error { color: var(--p-danger, #f87171); }
.cc__link { font-size: 0.82rem; }
.cc__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
.cc__actions .material-icons { font-size: 1rem; margin-right: 0.25rem; }
/* Big enough to scan from another phone held at arm's length. */
.cc__qr {
  display: block;
  width: 14rem;
  max-width: 100%;
  margin-top: 0.75rem;
  border-radius: var(--p-radius);
  background: #fff;
  image-rendering: pixelated;
}
</style>
