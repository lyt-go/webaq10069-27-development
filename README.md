# 资源拆包站

登记模块拆包记录，核对分片前后的加载体积与下载耗时变化。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/views/HandoffInboxView.vue   制品交接收件页（/handoff）
│   ├── src/views/HandoffReplayView.vue  离线图册复查页（/handoff/:number/replay/:visitId）
│   ├── src/domain/           每个模块独立数据计算与状态逻辑（handoff.ts 为交接领域逻辑）
│   ├── src/replay/           离线复放：把收件材料组装成自包含离线页
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/api/handoff-service.ts 制品交接服务：生成交接件、导入补件、复查办结
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化（含 handoff-store）
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 模块登记 | `module` | 模块登记 | 模块路径、导出符号、依赖数量 |
| 拆分策略 | `split` | 拆分策略 | 策略名称、分割依据、产出数量 |
| 导入图谱 | `imports` | 导入图谱 | 源模块、目标模块、导入方式 |
| 公共抽离 | `shared` | 公共抽离 | 抽离模块、复用次数、抽离体积 |
| 供应商库 | `vendor` | 供应商库 | 库名、版号、按需状态 |
| 入口清单 | `entry` | 入口清单 | 入口路径、挂载路由、首次加载 |
| 动态导入 | `dynamic` | 动态导入 | 目标模块、导入条件、触发方式 |
| 体积统计 | `size` | 体积统计 | 分片编号、压缩前、压缩后 |
| 死码检测 | `dead` | 死码检测 | 文件路径、函数名、引用链 |
| 循环依赖 | `cycled` | 循环依赖 | 起始模块、循环路径、依赖长度 |
| CSS抽离 | `extract` | CSS抽离 | 样式文件、提取规则、生成路径 |
| 文件名哈希 | `hashes` | 文件名哈希 | 原始路径、哈希算法、指纹字符 |
| 运行时块 | `runtime` | 运行时块 | 块标识、包含清单、更新标记 |
| 异步分块 | `async_chunk` | 异步分块 | 分块名称、触发路由、预加载标记 |
| 源码映射 | `sourcemap` | 源码映射 | 源映射文件、映射类型、覆盖模块 |
| 拆包报告 | `report2` | 拆包报告 | 报告标题、分析版本、改善建议 |
| 版本对比 | `compare2` | 版本对比 | 基准版本、对比版本、体积差异 |
| 压缩实验 | `brotli` | 压缩实验 | 算法名称、原体积、压缩体积 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `chunk-station:entries` 这一项，或调用 `resetModule(模块)`。

## 制品交接（离线图册复放）

体积统计等模块登记的拆包结果，以前只靠「导出JSON」交接，里面没有生产图册（`/desk.html`）
实际加载的文件，断网后无法复放。「制品交接」补上这条链路：

- **整理人生成交接件**：在 `/handoff` 页用同一轮真实访问抓取材料——首开取图册首页
  `/desk.html`，点击沿线才会收到的 `/profile.js` 也一并实际请求；浏览器真正收到几份，
  交接件里就只有几份。「生成首页交接件」复刻旧版缺件包，「生成完整交接件」包含两份材料，
  同一交接编号重导即为补件。
- **接手人断网复查**：导入交接件后，从 `/handoff` 收件或「异步分块」模块面板的
  「打开图册复查」进入离线页。离线页由收件里的本地材料组装（iframe 自包含文档 + CSP
  禁网），不会去线上地址取回缺失脚本：缺沿线脚本时点击「查看沿线剖面」没有结果，
  材料补齐后点击才会真正执行脚本、展开三段剖面。
- **结论分开办理**：每次打开图册登记一次真实访问，首开结论与点击沿线的结论分开记录；
  办理中的访问可稍后办结，补件后迟到的沿线结果仍补记进原来那次访问。
- **同号合并不回退**：同一交接编号并入同一份收件，材料按路径只增不减——甲浏览器已取得的
  制品不会被乙的缺件版本回退，乙也不会因改名或同号看到本地并不存在的完整包。
- 收件与复查记录持久化在 `chunk-station:handoffs`，刷新后从收件或异步分块都能回到
  已补齐的图册；清掉这一项即可重来。
