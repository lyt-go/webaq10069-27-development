import type { HandoffInbox } from './handoff-types'

// 制品交接收件的本地持久化：与业务记录分开存放，刷新、关掉再打开都还在。
const STORAGE_KEY = 'chunk-station:handoffs'

function readStorage(): HandoffInbox[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return []
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as HandoffInbox[]) : []
  } catch {
    return []
  }
}

let cache: HandoffInbox[] | null = null

export function allInboxes(): HandoffInbox[] {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function getInbox(number: string): HandoffInbox | null {
  return allInboxes().find((inbox) => inbox.number === number) ?? null
}

export function saveInbox(inbox: HandoffInbox): void {
  const list = allInboxes()
  const index = list.findIndex((item) => item.number === inbox.number)
  const next = index >= 0 ? list.map((item, i) => (i === index ? inbox : item)) : [...list, inbox]
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

// 清掉内存缓存，强制下次从 localStorage 重读（测试与调试使用）。
export function resetHandoffCache(): void {
  cache = null
}

export function handoffStorageKey(): string {
  return STORAGE_KEY
}
