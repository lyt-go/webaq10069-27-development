<template>
  <section class="page" data-module="handoff-replay">
    <header class="page-head">
      <div>
        <h2>离线图册复查</h2>
        <p class="page-desc">
          收件 {{ number }} · 第 {{ visitId }} 次访问。页面全部材料来自本地收件，断网可开，缺件也不会回线上地址取回。
        </p>
      </div>
      <div class="page-actions">
        <RouterLink class="btn" to="/handoff" data-testid="back-to-inbox">返回收件</RouterLink>
        <button
          v-if="visit && visit.state === '办理中'"
          class="btn"
          type="button"
          data-testid="end-visit"
          @click="endCurrent"
        >
          结束本次访问
        </button>
      </div>
    </header>

    <p class="status-legend" v-if="visit">
      <span class="legend-item" data-testid="replay-state">{{ visit.state }}</span>
      <span class="legend-item" data-testid="replay-open">首开：{{ visit.openConclusion }}</span>
      <span class="legend-item" data-testid="replay-profile">沿线：{{ visit.profileConclusion }}</span>
      <span class="legend-item" data-testid="replay-materials">材料：{{ materialLabel }}</span>
    </p>

    <p v-if="!hasProfileMaterial" class="handoff-hint" data-testid="replay-missing">
      本地收件缺少沿线脚本，本次点击沿线不会有结果；离线页不会向线上地址取回缺失脚本。
    </p>

    <p v-if="errorMessage" class="error-text" data-testid="replay-error">{{ errorMessage }}</p>

    <iframe
      v-if="srcdoc"
      ref="frameEl"
      class="replay-frame"
      data-testid="replay-frame"
      title="离线图册"
      :srcdoc="srcdoc"
      @load="onFrameLoad"
    ></iframe>

    <footer class="page-foot">
      <span v-if="message">{{ message }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { endAtlasVisit, inboxOf, reportProfileResult } from '@/api/handoff-service'
import { ATLAS_HOME_PATH, ATLAS_PROFILE_PATH, artifactFor, materialStatus } from '@/domain/handoff'
import { buildAtlasReplayDoc } from '@/replay/replay-doc'
import type { HandoffVisit } from '@/data/handoff-types'

const props = defineProps<{ number: string; visitId: string }>()

const visit = ref<HandoffVisit | null>(null)
const srcdoc = ref('')
const errorMessage = ref('')
const message = ref('')
const hasProfileMaterial = ref(false)
const frameEl = ref<HTMLIFrameElement | null>(null)

const visitIdNum = computed(() => Number(props.visitId))

const materialLabel = computed(() => {
  const inbox = inboxOf(props.number)
  if (!inbox) return '收件不存在'
  return materialStatus(inbox)
    .map((item) => `${item.name}${item.present ? '✓' : '✗'}`)
    .join(' ')
})

function load() {
  errorMessage.value = ''
  const inbox = inboxOf(props.number)
  if (!inbox) {
    errorMessage.value = `没有找到交接编号为 ${props.number} 的收件`
    return
  }
  const found = inbox.visits.find((item) => item.id === visitIdNum.value)
  if (!found) {
    errorMessage.value = `收件 ${props.number} 里没有第 ${props.visitId} 次访问`
    return
  }
  visit.value = found
  const home = artifactFor(inbox, ATLAS_HOME_PATH)
  if (!home) {
    errorMessage.value = '收件缺少图册首页材料，无法离线打开图册'
    return
  }
  const profile = artifactFor(inbox, ATLAS_PROFILE_PATH)
  hasProfileMaterial.value = Boolean(profile)
  srcdoc.value = buildAtlasReplayDoc(home.内容, profile?.内容 ?? null)
}

function onFrameLoad() {
  const doc = frameEl.value?.contentDocument
  doc?.addEventListener('handoff-profile-result', onProfileResult as EventListener)
}

function onProfileResult(event: Event) {
  const detail = (event as CustomEvent<{ ok?: boolean }>).detail
  const frameDoc = frameEl.value?.contentDocument
  const expanded = frameDoc?.querySelectorAll('#profile li').length ?? 0
  // 结论以离线页里的真实结果为准：脚本实际执行且三段确实展开才算成功。
  const ok = detail?.ok === true && expanded === 3
  const result = reportProfileResult(props.number, visitIdNum.value, ok)
  message.value = result.message
  const inbox = inboxOf(props.number)
  const found = inbox?.visits.find((item) => item.id === visitIdNum.value)
  if (found) {
    visit.value = found
  }
}

function endCurrent() {
  const result = endAtlasVisit(props.number, visitIdNum.value)
  message.value = result.message
  const inbox = inboxOf(props.number)
  const found = inbox?.visits.find((item) => item.id === visitIdNum.value)
  if (found) {
    visit.value = found
  }
}

onMounted(load)

onBeforeUnmount(() => {
  const doc = frameEl.value?.contentDocument
  doc?.removeEventListener('handoff-profile-result', onProfileResult as EventListener)
})
</script>
