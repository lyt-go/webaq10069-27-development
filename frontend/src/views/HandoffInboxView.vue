<template>
  <section class="page" data-module="handoff">
    <header class="page-head">
      <div>
        <h2>制品交接</h2>
        <p class="page-desc">
          整理人用同一轮真实访问把生产图册实际取得的材料打包交接；接手人断网后凭本地收件复放原访问。
        </p>
      </div>
    </header>

    <details class="cross-module-panel" open>
      <summary>整理人：生成制品交接件</summary>
      <div class="handoff-toolbar">
        <label class="handoff-field">
          <span>交接编号</span>
          <input v-model="generateNumber" data-testid="handoff-number" placeholder="ATLAS-0001" />
        </label>
        <button class="btn primary" type="button" data-testid="generate-full" :disabled="generating" @click="generate(true)">
          生成完整交接件（首开＋沿线）
        </button>
        <button class="btn" type="button" data-testid="generate-home-only" :disabled="generating" @click="generate(false)">
          生成首页交接件（旧版缺件）
        </button>
      </div>
      <p class="handoff-hint">同一轮真实访问实际收到几份材料，交接件里就只有几份；同一编号重导即为补件。</p>
    </details>

    <details class="cross-module-panel" open>
      <summary>接手人：导入交接件 / 补件</summary>
      <div class="handoff-toolbar">
        <input type="file" accept="application/json,.json" data-testid="import-file" @change="onImportFile" />
      </div>
      <p class="handoff-hint">同一交接编号并入同一份收件，无需另找同号档案或重新开办理；材料只增不减，缺件版本不会覆盖已取得的制品。</p>
    </details>

    <p v-if="message" class="handoff-message" data-testid="handoff-message">{{ message }}</p>

    <article v-for="inbox in inboxes" :key="inbox.number" class="inbox-card" :data-testid="`inbox-${inbox.number}`">
      <header class="inbox-head">
        <h3>收件 {{ inbox.number }}</h3>
        <span class="legend-item" :data-testid="`inbox-state-${inbox.number}`">{{ completenessLabel(inbox) }}</span>
      </header>

      <ul class="material-list" :data-testid="`materials-${inbox.number}`">
        <li v-for="item in materialStatus(inbox)" :key="item.path" :class="{ missing: !item.present }">
          <template v-if="item.present">
            {{ item.name }}（{{ item.path }}）：已取得 {{ item.artifact?.字节 }} 字节，取得于 {{ item.artifact?.取得时间 }}
          </template>
          <template v-else>
            {{ item.name }}（{{ item.path }}）：未取得
          </template>
        </li>
      </ul>

      <div class="page-actions">
        <button
          class="btn primary"
          type="button"
          :data-testid="`open-atlas-${inbox.number}`"
          @click="openAtlas(inbox.number)"
        >
          打开图册复查
        </button>
      </div>

      <ol class="visit-list" :data-testid="`visits-${inbox.number}`">
        <li v-for="visit in inbox.visits" :key="visit.id" class="visit-card" :data-testid="`visit-${inbox.number}-${visit.id}`">
          <div class="visit-head">
            <strong>第 {{ visit.id }} 次访问</strong>
            <span class="legend-item">{{ visit.state }}</span>
            <span class="legend-item" :data-testid="`visit-open-${inbox.number}-${visit.id}`">首开：{{ visit.openConclusion }}</span>
            <span class="legend-item" :data-testid="`visit-profile-${inbox.number}-${visit.id}`">沿线：{{ visit.profileConclusion }}</span>
            <button
              v-if="visit.state === '办理中'"
              class="link"
              type="button"
              :data-testid="`end-visit-${inbox.number}-${visit.id}`"
              @click="endVisit(inbox.number, visit.id)"
            >
              结束访问
            </button>
          </div>
          <ul class="event-list">
            <li v-for="(event, index) in visit.events" :key="index">{{ event.at }} · {{ event.detail }}</li>
          </ul>
        </li>
      </ol>
    </article>

    <p v-if="!inboxes.length" class="empty-state" data-testid="inbox-empty">尚未接收任何交接件。</p>

    <footer class="page-foot">
      <span>收件与复查记录保存在本机浏览器 localStorage（chunk-station:handoffs），刷新或重开都还在。</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import {
  endAtlasVisit,
  generateAndDownloadHandoff,
  importHandoff,
  listInboxes,
  openAtlasVisit,
} from '@/api/handoff-service'
import { ATLAS_DEFAULT_NUMBER, completenessLabel, materialStatus } from '@/domain/handoff'
import type { HandoffInbox } from '@/data/handoff-types'

const router = useRouter()
const inboxes = ref<HandoffInbox[]>([])
const message = ref('')
const generating = ref(false)
const generateNumber = ref(ATLAS_DEFAULT_NUMBER)

function refresh() {
  inboxes.value = [...listInboxes()]
}

async function generate(includeProfile: boolean) {
  generating.value = true
  message.value = ''
  try {
    const result = await generateAndDownloadHandoff(generateNumber.value, includeProfile)
    message.value = result.message
  } catch (error) {
    message.value = error instanceof Error ? error.message : '生成交接件失败'
  } finally {
    generating.value = false
  }
}

async function onImportFile(event: Event) {
  message.value = ''
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const result = importHandoff(text)
    message.value = result.message
    refresh()
  } catch (error) {
    message.value = error instanceof Error ? error.message : '导入交接件失败'
  } finally {
    input.value = ''
  }
}

function openAtlas(number: string) {
  message.value = ''
  const result = openAtlasVisit(number)
  if (!result.ok || result.visitId === undefined) {
    message.value = result.message
    return
  }
  void router.push({ name: 'handoff-replay', params: { number, visitId: result.visitId } })
}

function endVisit(number: string, visitId: number) {
  message.value = ''
  const result = endAtlasVisit(number, visitId)
  message.value = result.message
  refresh()
}

onMounted(refresh)
</script>
