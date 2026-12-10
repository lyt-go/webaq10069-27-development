import type {
  HandoffArtifact,
  HandoffInbox,
  HandoffPackage,
  HandoffVisit,
} from '@/data/handoff-types'

/**
 * 制品交接的领域逻辑：交接件解析、收件合并、复查访问的首开/沿线结论办理。
 * 全部为纯函数，不碰 localStorage，方便离线复查链路单测。
 */

// 生产图册（现场路线图册）在真实访问中会用到的两份材料：
// 首开拿到首页，点击「查看沿线剖面」后浏览器才会收到沿线脚本。
export const ATLAS_HOME_PATH = '/desk.html'
export const ATLAS_PROFILE_PATH = '/profile.js'
export const ATLAS_DEFAULT_NUMBER = 'ATLAS-0001'

export const REQUIRED_MATERIALS: { path: string; name: string }[] = [
  { path: ATLAS_HOME_PATH, name: '图册首页' },
  { path: ATLAS_PROFILE_PATH, name: '沿线脚本' },
]

export function newArtifact(path: string, content: string, at: string): HandoffArtifact {
  return { 路径: path, 内容: content, 字节: content.length, 取得时间: at }
}

export type ParsedPackage =
  | { ok: true; pkg: HandoffPackage; invalid: number }
  | { ok: false; message: string }

/**
 * 解析交接件文件。只认文件里真实携带的制品内容：
 * 不因改名、同号或任何「完整」自称而补出本地并不存在的材料。
 */
export function parseHandoffPackage(jsonString: string): ParsedPackage {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonString)
  } catch {
    return { ok: false, message: '交接件 JSON 解析失败，请检查文件' }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: '交接件格式不符合预期' }
  }
  const raw = parsed as Record<string, unknown>
  const number = typeof raw['交接编号'] === 'string' ? raw['交接编号'].trim() : ''
  if (!number) {
    return { ok: false, message: '交接件缺少交接编号' }
  }
  const list = raw['制品']
  if (!Array.isArray(list)) {
    return { ok: false, message: '交接件缺少制品清单' }
  }
  const artifacts: HandoffArtifact[] = []
  let invalid = 0
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      invalid++
      continue
    }
    const entry = item as Record<string, unknown>
    const path = typeof entry['路径'] === 'string' ? entry['路径'].trim() : ''
    const content = typeof entry['内容'] === 'string' ? entry['内容'] : null
    if (!path || content === null) {
      invalid++
      continue
    }
    artifacts.push({
      路径: path,
      内容: content,
      字节: typeof entry['字节'] === 'number' && entry['字节'] >= 0 ? entry['字节'] : content.length,
      取得时间: typeof entry['取得时间'] === 'string' ? entry['取得时间'] : '',
    })
  }
  if (artifacts.length === 0) {
    return { ok: false, message: invalid > 0 ? '交接件里没有可用的制品' : '交接件是空包，没有任何制品' }
  }
  const source = (raw['来源访问'] ?? {}) as Record<string, unknown>
  return {
    ok: true,
    invalid,
    pkg: {
      交接编号: number,
      生成时间: typeof raw['生成时间'] === 'string' ? raw['生成时间'] : '',
      来源访问: {
        首页: typeof source['首页'] === 'string' ? source['首页'] : ATLAS_HOME_PATH,
        沿线脚本: typeof source['沿线脚本'] === 'string' ? source['沿线脚本'] : ATLAS_PROFILE_PATH,
      },
      制品: artifacts,
    },
  }
}

export function artifactFor(inbox: HandoffInbox, path: string): HandoffArtifact | undefined {
  return inbox.artifacts.find((item) => item.路径 === path)
}

/** 历史可读范围：逐项列出必需材料里本地真正取得了哪几份。 */
export function materialStatus(inbox: HandoffInbox): { path: string; name: string; present: boolean; artifact?: HandoffArtifact }[] {
  return REQUIRED_MATERIALS.map((item) => {
    const artifact = artifactFor(inbox, item.path)
    return { ...item, present: Boolean(artifact), artifact }
  })
}

export function missingMaterialNames(inbox: HandoffInbox): string[] {
  return materialStatus(inbox).filter((item) => !item.present).map((item) => item.name)
}

export function isComplete(inbox: HandoffInbox): boolean {
  return missingMaterialNames(inbox).length === 0
}

export function completenessLabel(inbox: HandoffInbox): string {
  const missing = missingMaterialNames(inbox)
  return missing.length === 0 ? '材料齐（可断网复放）' : `缺件（缺${missing.join('、')}）`
}

/**
 * 把交接件并入收件：同一交接编号并入同一份收件，不另开办理。
 * 材料按路径只增不减——已实际取得的制品不会被缺件版本回退或覆盖。
 */
export function applyPackage(
  inbox: HandoffInbox | null,
  pkg: HandoffPackage,
  now: string,
): { inbox: HandoffInbox; added: number; skipped: number } {
  const base: HandoffInbox = inbox ?? {
    number: pkg.交接编号,
    artifacts: [],
    visits: [],
    createdAt: now,
    updatedAt: now,
  }
  const merged = [...base.artifacts]
  let added = 0
  let skipped = 0
  for (const artifact of pkg.制品) {
    if (merged.some((item) => item.路径 === artifact.路径)) {
      skipped++
      continue
    }
    merged.push({ ...artifact, 收录时间: now })
    added++
  }
  return { inbox: { ...base, artifacts: merged, updatedAt: now }, added, skipped }
}

function nextVisitId(visits: HandoffVisit[]): number {
  return Math.max(0, ...visits.map((visit) => visit.id)) + 1
}

/**
 * 打开图册复查：每次打开都是一次新的真实访问。
 * 首开结论只看本地是否真有首页材料，与沿线材料是否齐全无关。
 */
export function startVisit(inbox: HandoffInbox, now: string): { inbox: HandoffInbox; visit: HandoffVisit } {
  const hasHome = Boolean(artifactFor(inbox, ATLAS_HOME_PATH))
  const visit: HandoffVisit = {
    id: nextVisitId(inbox.visits),
    startedAt: now,
    openConclusion: hasHome ? '成功' : '失败',
    profileConclusion: '未点击',
    state: '办理中',
    endedAt: null,
    events: [
      {
        at: now,
        type: '首开',
        detail: hasHome ? '首开成功：已从本地材料打开图册首页' : '首开失败：收件缺少图册首页材料',
      },
    ],
  }
  return { inbox: { ...inbox, visits: [...inbox.visits, visit], updatedAt: now }, visit }
}

function updateVisit(
  inbox: HandoffInbox,
  visitId: number,
  now: string,
  change: (visit: HandoffVisit) => HandoffVisit,
): { inbox: HandoffInbox; visit: HandoffVisit } | { error: string } {
  const visit = inbox.visits.find((item) => item.id === visitId)
  if (!visit) {
    return { error: `收件 ${inbox.number} 里没有第 ${visitId} 次访问` }
  }
  if (visit.state === '已办结') {
    return { error: `第 ${visitId} 次访问已办结，不能再改动` }
  }
  const next = change(visit)
  return {
    inbox: {
      ...inbox,
      visits: inbox.visits.map((item) => (item.id === visitId ? next : item)),
      updatedAt: now,
    },
    visit: next,
  }
}

/**
 * 记录一次「查看沿线剖面」点击的真实结果。
 * ok 必须来自离线页里沿线脚本的实际执行，而不是材料清单的推测。
 */
export function recordProfileResult(
  inbox: HandoffInbox,
  visitId: number,
  ok: boolean,
  now: string,
): { inbox: HandoffInbox; visit: HandoffVisit } | { error: string } {
  return updateVisit(inbox, visitId, now, (visit) => ({
    ...visit,
    profileConclusion: ok ? '成功' : '未办结',
    events: [
      ...visit.events,
      ok
        ? { at: now, type: '沿线', detail: '点击沿线：沿线脚本已在离线页实际执行，剖面三段实际展开' }
        : { at: now, type: '沿线', detail: '点击沿线：本地缺少沿线脚本，离线页未向线上地址取回，本次未办结' },
    ],
  }))
}

/**
 * 办结一次仍在等待的访问。
 * 若沿线结论还停在「未办结」而补件已把沿线脚本收进本地收件，
 * 迟到的沿线结果在办结时补记为「成功」，并保留当初未办结的事件记录。
 */
export function endVisit(
  inbox: HandoffInbox,
  visitId: number,
  now: string,
): { inbox: HandoffInbox; visit: HandoffVisit } | { error: string } {
  return updateVisit(inbox, visitId, now, (visit) => {
    const events = [...visit.events]
    let profileConclusion = visit.profileConclusion
    if (profileConclusion === '未办结') {
      if (artifactFor(inbox, ATLAS_PROFILE_PATH)) {
        profileConclusion = '成功'
        events.push({ at: now, type: '沿线', detail: '补件后办结：沿线脚本已收录进本地收件，迟到的沿线结果补记为成功' })
      } else {
        events.push({ at: now, type: '沿线', detail: '办结时沿线仍未办结：本地仍缺沿线脚本' })
      }
    }
    events.push({ at: now, type: '办结', detail: '本次访问已办结' })
    return { ...visit, profileConclusion, state: '已办结', endedAt: now, events }
  })
}
