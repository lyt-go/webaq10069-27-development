import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import HandoffInboxView from '@/views/HandoffInboxView.vue'
import HandoffReplayView from '@/views/HandoffReplayView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/handoff', name: 'handoff', component: HandoffInboxView },
    { path: '/handoff/:number/replay/:visitId', name: 'handoff-replay', component: HandoffReplayView, props: true },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
