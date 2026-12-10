/** 制品交接：交接件文件、收件与复查访问的类型。 */

/**
 * 交接件里的一份制品材料。
 * 内容必须是整理人那一轮真实访问中浏览器实际收到的文件，
 * 字段沿用交接件文件里的中文键名，导入导出不再做映射。
 */
export type HandoffArtifact = {
  路径: string
  内容: string
  字节: number
  取得时间: string
  /** 接手人把这份材料收录进本地收件的时间（仅收件里有）。 */
  收录时间?: string
}

/** 整理人导出的交接件文件内容（同号重导即补件）。 */
export type HandoffPackage = {
  交接编号: string
  生成时间: string
  来源访问: { 首页: string; 沿线脚本: string }
  制品: HandoffArtifact[]
}

export type VisitEvent = { at: string; type: string; detail: string }

export type OpenConclusion = '成功' | '失败'
export type ProfileConclusion = '未点击' | '未办结' | '成功'

/**
 * 一次真实复查访问。
 * 首开结论与点击沿线的结论分开记录、分开办理；
 * 办理中的访问可以稍后办结，迟到的沿线结果仍写回本次记录。
 */
export type HandoffVisit = {
  id: number
  startedAt: string
  openConclusion: OpenConclusion
  profileConclusion: ProfileConclusion
  state: '办理中' | '已办结'
  endedAt: string | null
  events: VisitEvent[]
}

/**
 * 一份收件：同一交接编号下，本地真正取得的材料与全部复查访问。
 * 材料只增不减，历史可读范围以实际收到的制品为准。
 */
export type HandoffInbox = {
  number: string
  artifacts: HandoffArtifact[]
  visits: HandoffVisit[]
  createdAt: string
  updatedAt: string
}
