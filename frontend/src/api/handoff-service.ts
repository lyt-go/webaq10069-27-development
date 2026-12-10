import {
  ATLAS_DEFAULT_NUMBER,
  ATLAS_HOME_PATH,
  ATLAS_PROFILE_PATH,
  applyPackage,
  endVisit,
  newArtifact,
  parseHandoffPackage,
  recordProfileResult,
  startVisit,
} from '@/domain/handoff'
import { allInboxes, getInbox, saveInbox } from '@/data/handoff-store'
import type { HandoffArtifact, HandoffInbox, HandoffPackage } from '@/data/handoff-types'
import type { ActionResult } from '@/data/types'

// 制品交接的本地服务：整理人生成交接件，接手人导入、复查、办结。

function now(): string {
  return new Date().toISOString()
}

// ===== 整理人：用同一轮真实访问生成材料 =====

/**
 * 真实访问生产图册并把浏览器实际收到的文件打包成交接件：
 * 首开取图册首页，点击沿线才会收到沿线脚本。
 * 实际收到几份就装几份——取不到的文件不会出现在交接件里。
 */
export async function captureAtlasHandoff(
  number: string,
  options: { includeProfile?: boolean } = {},
): Promise<{ ok: boolean; message: string; pkg?: HandoffPackage }> {
  const includeProfile = options.includeProfile !== false
  const at = now()
  const artifacts: HandoffArtifact[] = []
  const failures: string[] = []

  try {
    const homeRes = await fetch(ATLAS_HOME_PATH, { cache: 'no-store' })
    if (homeRes.ok) {
      artifacts.push(newArtifact(ATLAS_HOME_PATH, await homeRes.text(), at))
    } else {
      failures.push(`图册首页（HTTP ${homeRes.status}）`)
    }
  } catch {
    failures.push('图册首页（请求失败）')
  }

  if (includeProfile) {
    try {
      const profileRes = await fetch(ATLAS_PROFILE_PATH, { cache: 'no-store' })
      if (profileRes.ok) {
        artifacts.push(newArtifact(ATLAS_PROFILE_PATH, await profileRes.text(), at))
      } else {
        failures.push(`沿线脚本（HTTP ${profileRes.status}）`)
      }
    } catch {
      failures.push('沿线脚本（请求失败）')
    }
  }

  const trimmed = number.trim() || ATLAS_DEFAULT_NUMBER
  const pkg: HandoffPackage = {
    交接编号: trimmed,
    生成时间: at,
    来源访问: { 首页: ATLAS_HOME_PATH, 沿线脚本: ATLAS_PROFILE_PATH },
    制品: artifacts,
  }
  if (artifacts.length === 0) {
    return { ok: false, message: `这一轮真实访问没有收到任何材料：${failures.join('、')}` }
  }
  const message = failures.length
    ? `交接件 ${trimmed} 已生成：实际取得 ${artifacts.length} 份材料，未取得 ${failures.join('、')}`
    : `交接件 ${trimmed} 已生成：同一轮真实访问实际取得 ${artifacts.length} 份材料`
  return { ok: true, message, pkg }
}

export function downloadHandoffPackage(pkg: HandoffPackage): void {
  const content = JSON.stringify(pkg, null, 2)
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `制品交接-${pkg.交接编号}.json`
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export async function generateAndDownloadHandoff(
  number: string,
  includeProfile: boolean,
): Promise<ActionResult> {
  const result = await captureAtlasHandoff(number, { includeProfile })
  if (!result.ok || !result.pkg) {
    return { ok: false, message: result.message }
  }
  downloadHandoffPackage(result.pkg)
  return { ok: true, message: result.message }
}

// ===== 接手人：导入交接件 / 补件 =====

export type ImportHandoffResult = {
  ok: boolean
  message: string
  number?: string
  added: number
  skipped: number
}

/**
 * 导入交接件。同一交接编号并入同一份收件，不另开办理；
 * 材料按路径只增不减，缺件版本不会覆盖本地已实际取得的制品。
 */
export function importHandoff(jsonString: string): ImportHandoffResult {
  const parsed = parseHandoffPackage(jsonString)
  if (!parsed.ok) {
    return { ok: false, message: parsed.message, added: 0, skipped: 0 }
  }
  const at = now()
  const existing = getInbox(parsed.pkg.交接编号)
  const { inbox, added, skipped } = applyPackage(existing, parsed.pkg, at)
  saveInbox(inbox)
  const invalidNote = parsed.invalid > 0 ? `，${parsed.invalid} 份制品无效被跳过` : ''
  return {
    ok: true,
    number: inbox.number,
    added,
    skipped,
    message: existing
      ? `交接件 ${inbox.number} 已并入原收件：新收 ${added} 份材料，${skipped} 份本地已有${invalidNote}`
      : `交接件 ${inbox.number} 已接收：新收 ${added} 份材料${invalidNote}`,
  }
}

// ===== 收件与复查访问 =====

export function listInboxes(): HandoffInbox[] {
  return allInboxes()
}

export function inboxOf(number: string): HandoffInbox | null {
  return getInbox(number)
}

/** 从收件或异步分块打开图册复查：每次打开都登记一次新的真实访问。 */
export function openAtlasVisit(number: string): { ok: boolean; message: string; visitId?: number } {
  const inbox = getInbox(number)
  if (!inbox) {
    return { ok: false, message: `没有找到交接编号为 ${number} 的收件` }
  }
  const { inbox: next, visit } = startVisit(inbox, now())
  saveInbox(next)
  return { ok: true, message: `第 ${visit.id} 次访问已登记，首开${visit.openConclusion}`, visitId: visit.id }
}

/** 记录离线页里点击沿线的真实结果（由复查页在实际执行后回报）。 */
export function reportProfileResult(number: string, visitId: number, ok: boolean): ActionResult {
  const inbox = getInbox(number)
  if (!inbox) {
    return { ok: false, message: `没有找到交接编号为 ${number} 的收件` }
  }
  const result = recordProfileResult(inbox, visitId, ok, now())
  if ('error' in result) {
    return { ok: false, message: result.error }
  }
  saveInbox(result.inbox)
  return { ok: true, message: ok ? '沿线剖面已实际展开' : '本次点击沿线未办结' }
}

/** 办结一次仍在等待的访问；补件后迟到的沿线结果会补记进这次记录。 */
export function endAtlasVisit(number: string, visitId: number): ActionResult {
  const inbox = getInbox(number)
  if (!inbox) {
    return { ok: false, message: `没有找到交接编号为 ${number} 的收件` }
  }
  const result = endVisit(inbox, visitId, now())
  if ('error' in result) {
    return { ok: false, message: result.error }
  }
  saveInbox(result.inbox)
  return { ok: true, message: `第 ${visitId} 次访问已办结，沿线结论「${result.visit.profileConclusion}」` }
}
