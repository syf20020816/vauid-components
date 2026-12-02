# 测试覆盖率基线报告（spec 14.4）

- 日期：2026-12-02
- 工具：`@vitest/coverage-v8@4.1.10` + `vitest@4.1.10`（版本精确对齐，vitest 4 复用 `vite.config.ts` 的 plugins/alias，通过 `vitest.config.ts` + `mergeConfig` 合并）
- 命令：`pnpm run test:coverage`（即 `vitest run --coverage`，provider=v8）
- 产物：`coverage/`（text + html + json-summary），已加入 `.gitignore`
- 阈值：本轮**未设置**，仅出基线

> 测量口径说明：测量时工作区同时存在另一并行任务新增的 `components/tile/__tests__/iframeTile.test.ts`（11 例）及 `tile/iframe.tsx` 配套改动，非本任务产物。原始基线为 **7 个测试文件 / 81 例**，本次实测 **8 个文件 / 92 例全过**；下表数字为含并行改动的实测值。

## 一、总体汇总（All files）

| Statements | Branches | Functions | Lines |
|-----------:|---------:|----------:|------:|
| **20.98%** | **18.01%** | **19.11%** | **21.3%** |

（对应 `total`：语句 510/2430，分支 222/1232，函数 95/497，行 473/2220）

## 二、分模块聚合

按 `components/<模块>` 聚合（依据 `coverage/coverage-summary.json`）。「有测试」指该模块存在可被 vitest 收集的 `*.test.*` 文件。

| 模块 | Lines% | Branches% | 测试状态 |
|------|-------:|----------:|----------|
| collab | **89.2%** | **72.5%** | 有测试（collab.test.ts，10 例） |
| remote-support | 29.9% | 31.1% | 有测试（remoteSupport.test.ts，27 例） |
| layout | 26.8% | 25.6% | 有测试（layoutMode 12 例 + shortcut 14 例 + benchmark 5 例）⚠️ 见下方说明 |
| whiteboard | 25.0% | 16.7% | 有测试（collabShapes.test.ts，11 例） |
| tile | 9.3% | 10.5% | 测量期间并行新增 iframeTile.test.ts（11 例，仅覆盖 iframe.tsx）；audio/video/wrap 等无测试 |
| trigger | 12.5% | 0% | 无测试（config.ts 被其他模块 import 带出） |
| std | 2.9% | 0% | 无测试（cls.ts 被 useCls 相关代码带出） |
| settings | 0.7% | 0% | 有测试但仅 langSelect.test.ts 2 例 |
| controller | 0% | 0% | 无测试（device/leave/useDevice/useScreenShare 均为 0） |
| dropdown | 0% | 0% | 无测试 |
| input | 0% | 0% | 无测试 |
| participant | 0% | 0% | 无测试 |
| prejoin | 0% | 0% | 无测试 |
| room | 0% | 0% | 无测试 |
| status | 0% | 0% | 无测试 |
| button / checkbox / select / slider / tag / svg | 未出现 | 未出现 | 无测试，且未被任何测试的模块图引用——v8 报告只统计被测试加载的文件，故不在报告中出现（即实际为 0 覆盖） |

### ⚠️ 关键发现：`layout/__tests__/layout.tsx` 从未被 vitest 收集

该文件是布局渲染测试（组件级），但文件名不符合 vitest 默认收集模式 `**/*.{test,spec}.?(c|m)[jt]s?(x)`，**81/92 例基线均不包含它**。这直接解释了 layout hooks（useEngine/useTileDragSort 等）、thumbnail.tsx、participant/* 等为什么是 0%——它们本应被 layout.tsx 的渲染触及。重命名为 `layout.test.tsx` 即可被收集（本次未改动，遵守「不修改现有测试」约束）。修正后 layout 与 participant 的覆盖率会有一次跳变，届时需重出基线。

## 三、缺口分析

### 核心逻辑模块（目标 ≥80%）——均未达标

| 目标 | 现状 | 差距 |
|------|------|------|
| layout engine（compute.ts 布局计算核心） | Lines 57.4% / Branch 49.5% | 分支差 30pct；未覆盖区域集中在 worker/proxy（0%）、watcher/node+size（≈0%）、stylesheet.ts（5.9%，DOM 样式生成）、engine/cache.ts（52%） |
| collab（yjs 协同） | Lines 89.2% / Branch 72.5% | **唯一接近达标**的模块；缺口在 envelope.ts 分支（63.6%）与 yjs.ts 边界分支（78.6%），补异常/边界用例即可 |
| whiteboard shapes（collabShapes.ts） | Lines 42.9% / Branch 37.8% | 未覆盖 108-142、211-254 行（形状序列化/反序列化分支），且 tool.tsx（UI，55 行）完全 0% |
| remote-support 纯函数（annotationShapes.ts） | Lines 56.8% / Branch 57.8% | pointerFrame.ts 已 96%，缺口集中在 annotationShapes 未覆盖的 300-351 行区段；annotation.tsx / mouse.tsx 为 UI 组件 0% |
| std hooks | Lines 2.9% / Branch 0% | std/ctx/hooks.ts（27 行）、std/hooks/cls.ts（分支 0%）全裸奔，它们是所有组件的地基 |

### UI 组件现状

controller / dropdown / input / participant / prejoin / room / settings / status / tile(除 iframe) / trigger 等几乎全部 0%。当前测试环境是**裸 node**（无 DOM）：JSB 无、window/document 不存在，React 组件挂载渲染不可能进行。因此「UI 组件 Lines ≥60%」目标在当前环境下**不可达成**，需要后续接入 jsdom + @testing-library/react（配套 user-event）后再立 UI 覆盖目标；届时 button/checkbox/select/slider/tag 等 6 个纯 UI 模块也才会首次进入覆盖率统计。

## 四、补测优先级建议（低覆盖 × 高业务价值）

1. `components/layout/__tests__/layout.tsx` → **改名 `layout.test.tsx`**（零成本解锁已写好的 11+ 用例与一串 0% 模块，收益最大）
2. `components/layout/engine/compute.ts` — 布局计算核心（57.4%），补分页/聚焦/边距分支与 cache 失效路径（engine/cache.ts 52%）
3. `components/std/ctx/hooks.ts` + `components/std/hooks/cls.ts` — 全组件地基，行数少、纯逻辑、可裸 node 直测
4. `components/whiteboard/collabShapes.ts` — 形状序列化边界（108-142、211-254 行），whiteboard 数据正确性关键
5. `components/remote-support/annotationShapes.ts` — 300-351 行区段补齐，向 ≥80% 收口
6. `components/collab/envelope.ts` — 分支 63.6%，补异常/半包/粘包边界用例（离 80% 最近）
7. `components/layout/engine/watcher/node.ts` / `size.ts` — 视口监听纯逻辑部分（ResizeObserver 需 mock，jsdom 接入后更顺）
8. `components/tile/audio.tsx`（175 行，tile 内最大文件）— 依赖 jsdom 环境，属 UI 测试接入后的第一批
9. `components/settings/hooks/useSettings.ts` + `settings/shortcuts.tsx` — 设置域状态逻辑
10. `components/controller/hooks/useDevice.ts` / `useScreenShare.ts` — 设备管理 hook，接 jsdom 后优先

## 五、复现与产物

```bash
pnpm run test:coverage   # vitest run --coverage
```

- 终端 text 汇总 + `coverage/index.html`（HTML 明细）+ `coverage/coverage-summary.json`（本次聚合数据源）
- 配置：`vitest.config.ts`（coverage.include `components/**`；exclude：`**/__tests__/**`、`**/*.d.ts`、`components/style/**`、`**/index.scss`、`**/index.ts` 桶文件）
- 下一步（后续任务）：接入 jsdom + testing-library 后修正 layout.test.tsx 收集问题，再重出基线并设定 thresholds

## 六、补测后（spec 14.4 第二轮）

- 日期：2026-12-02（同日补测）
- 变更：接入 `jsdom@31` + `@testing-library/react@16.3.3`（devDependencies）；原 `layout/__tests__/layout.tsx` 改名 `layout.test.tsx` 并补 jsdom 环境断言（`// @vitest-environment jsdom`，断言用原生 expect，未装 jest-dom）；新增 std / engine compute / engine cache / whiteboard hooks 测试；collab.test.ts 与 remoteSupport.test.ts 追加边界用例
- 测试规模：**8 文件 / 92 例 → 14 文件 / 184 例**（+92 例，全过）；`npx tsc --noEmit` 零错误

### 总体汇总（All files，补测后）

| Statements | Branches | Functions | Lines |
|-----------:|---------:|----------:|------:|
| **39.41%** | **34.88%** | **33.66%** | **40.58%** |

（对应 `total`：语句 963/2443，分支 434/1244，函数 168/499，行 905/2230）

### 目标模块前后对比（Lines% | Branches%）

| 模块 | 基线 | 补测后 | 说明 |
|------|------|--------|------|
| std | 2.9% / 0% | **85.7% / 89.5%** | ✅ 模块达标；cls.ts 100%/100%，ctx/hooks 85.2%（剩余为 useRoomCtxLayout 卸载解绑分支） |
| collab | 89.2% / 72.5% | **96.4% / 92.5%** | ✅ 模块达标；envelope.ts 100%/100%（异常/半包/粘包/JSON 边界已补齐） |
| layout | 26.8% / 25.6% | **61.1% / 55.0%** | 模块未达 80%（见剩余缺口）；核心单文件已达标：compute.ts 97.5%/95.3%、cache.ts 100%/89.5%、entity.tsx 100%、useEngine.ts 88.9%、watcher/node 94.1%、stylesheet 88.2% |
| whiteboard | 25.0% / 16.7% | **58.3% / 41.9%** | 数据层达标：collabShapes.ts 100%/97.3%（原 42.9%）；缺口全在 tool.tsx（UI，并行任务改动中）与 index.tsx |
| remote-support | 29.9% / 31.1% | **40.4% / 37.9%** | 纯逻辑达标：annotationShapes.ts 88.4%/81.3%（drawAnnotation 300-351 区段全覆盖）、pointerFrame 96%；缺口全在 annotation.tsx / mouse.tsx（依赖真实 canvas 2D） |
| tile | 9.3% / 10.5% | 15.9% / 24.1% | 未动（iframe 由并行任务覆盖）；audio/video/wrap 等仍待 UI 测试 |

### layout.test.tsx 解锁与修复说明

1. **收集解锁**：`layout.tsx → layout.test.tsx` 后被 vitest 收集。原文件实为布局 demo 组件（`Page`），不含任何用例；现保留原场景改为 9 个交互用例（初始渲染/聚焦/全屏/增删实体/分页/设备切换/动画选项/卸载清理），解锁 layout/index、entity、tile/wrap、useEngine、useTileDragSort 等首次进入统计。
2. **环境适配**（不改业务行为）：jsdom 注入 ResizeObserver no-op stub（引擎 watch 依赖）；stub `HTMLElement.prototype.getBoundingClientRect` 提供固定舞台 1280×720（jsdom 布局为 0 尺寸）。
3. **补测过程中发现的既有行为**（测试已适配，未改业务代码）：`engine.addEntity` / `setEntities` 按引用持有调用方传入的 entities 数组并直接 push——跨用例共享同一数组会互相污染，测试中每个用例用全新数组。业务侧如需消除该副作用，建议后续在 `setEntities` 内做浅拷贝。
4. **断言口径**：删除实体后 DOM 顺序经 React keyed diff 重排，按 id 集合断言（不依赖渲染顺序）。

### 剩余缺口与后续项（jsdom UI 测试第二批）

- layout：worker/proxy.ts（0%，需 Worker mock/MessageChannel 假通道）、watcher/size.ts 回调区（54.5%，ResizeObserver 回调触发需在测试里手动 flush）、useTileDragSort（33.7%，需 jsdom 指针事件序列）、thumbnail.tsx / useKeyboardNav / useDragSort（0%，UI 交互）
- whiteboard：tool.tsx（并行无障碍任务改动中，暂不测）与 index.tsx（react-konva 渲染，需 jsdom + konva mock）
- remote-support：annotation.tsx / mouse.tsx 依赖真实 canvas 2D（jsdom 无实现），需 `node-canvas`/`@napi-rs/canvas` 或浏览器端补测
- tile：audio.tsx（175 行）/ video.tsx / note.tsx 依赖媒体元素与 JSB
- controller / settings / room / prejoin / participant / trigger / dropdown / input / status：仍为 0 或接近 0，属 UI 测试接入后的批量补测对象
- 建议：下轮设定 thresholds（如 lines 40 → 逐步上调），并把 `**/index.tsx` 是否纳入统计口径明确下来（当前 `**/index.ts` 排除规则同时排除了 `layout/index.tsx` 这类含逻辑的组件文件）

## 七、UI 测试第二批（spec 14.4 第二批）

- 日期：2026-12-02
- 范围：UI 组件模块补测，目标「UI 组件模块 Lines ≥60%」，全部达标
- 新增 12 个测试文件 / **186 例**：dropdown 20、select 20、trigger 23、slider 19、button 9、input 21、checkbox 8、tag 6、useSettings 7、settingsSections 17、shortcuts 11、tileMedia 25
- 测试规模：**14 文件 / 186 例 → 26 文件 / 372 例**（全过）；`npx tsc --noEmit` 零错误

### ⚠️ 统计口径修正（vitest.config.ts，非业务代码）

排除规则 `**/index.ts` 在 vitest 4 下会**连带排除承载组件逻辑的 `index.tsx`**（dropdown / select / slider / button / checkbox / tag / input / tile 等组件本体），导致这些模块在覆盖率报告中恒为 0 或缺失（即上一轮「剩余缺口」里预留的口径问题）。已改为**精确列举 6 个纯 re-export 桶文件**（components/index.ts、std/index.ts、collab/index.ts、remote-support/index.ts、layout/engine/index.ts、layout/engine/worker/index.ts）；`std/util/index.ts` 含逻辑，保留统计。同时排除 `**/.DS_Store` 与 `**/*.md`（coverage all 模式扫到后 rolldown 解析失败产生噪声日志，文件本身已被排除、无数字影响）。

### 总体汇总（All files，本批后）

| Statements | Branches | Functions | Lines |
|-----------:|---------:|----------:|------:|
| **56.29%** | **54.16%** | **51.56%** | **57.8%** |

（对应 `total`：语句 1824/3240，分支 988/1824，函数 345/669，行 1692/2927）

### 目标 UI 模块 Lines% | Branches%（基线 → 本批后）

| 模块 | 基线 | 本批后 | 关键单文件 |
|------|------|--------|-----------|
| dropdown | 0% / 0% | **87.9% / 72.6%** | index.tsx 90.6%/74.4%（rightCtxMenu.tsx 未覆盖，右键菜单辅助逻辑） |
| select | 未出现 | **91.7% / 77.7%** | index.tsx 91.7%/77.7% |
| trigger | 12.5% / 0% | **89.4% / 74.3%** | index.tsx 88.6%/75.2%、menuKeyboard 90%/60%、config 100% |
| slider | 未出现 | **100% / 95.6%** | index.tsx 100%/95.6%（仅 div/math 分支残留） |
| button | 未出现 | **100% / 100%** | — |
| input | 0% / 0% | **100% / 93.8%** | index/number/password/textArea 全量，types.ts 为纯类型 |
| checkbox | 未出现 | **100% / 100%** | — |
| tag | 未出现 | **100% / 100%** | — |
| settings | 0.7% / 0% | **95.6% / 92.4%** | useSettings 100%/100%、shortcuts.tsx 100%/95.7%、cards/row 100%；audio.tsx 80%（mediaDevices 分支 33%） |
| tile | 9.3% / 10.5% | **66.1% / 65.9%** | video.tsx 100%/73.3%、wrap 100%、audio.tsx 65.7%（draw/rAF 主链已覆盖）；note.tsx 0%（6 行）、iframe.tsx 45.5%（并行任务范围） |

附带收益：status 38.1%（TileWrap 悬浮层带出 focus/fullScreen/tooltip 100%）、participant 52.4%（avatar 94%）、svg 93.3%。

### 测试环境适配（均为 stub，不改业务代码）

- RcTrigger 弹层依赖 ResizeObserver → no-op stub；关闭后弹层保留 DOM 以 `rc-trigger-popup-hidden` 隐藏 → 断言统一走容器类名而非 `queryByRole` 为 null
- jsdom 无媒体状态机 → spy play/pause + WeakSet 模拟 `paused` getter；无 canvas 2D → getContext stub；Web Audio 链 → MediaStream/AudioContext/AnalyserNode 注入 globalThis，rAF 手动 pump 驱动限帧/不可见分支
- jsdom 无 pointer capture → Element.prototype.setPointerCapture/releasePointerCapture no-op；track 几何 stub 为固定矩形供 pointer 取值

### 补测中发现的组件现状（记录，未修）

1. **Trigger** `classNames.button / icon / dropdown` 三个 prop 传入但组件未拼接（`styles` 正常透传），自定义类名实际不生效
2. **Trigger** 键盘 Enter 选中后未归还焦点（Dropdown/Select 均有 `closeAndRefocus`，Trigger 的 `selectActive` 缺这一步），焦点停留在已隐藏菜单项上
3. **Trigger** 内层 Button 的 onClick `stopPropagation`，按钮本身点击无法开合菜单（经 icon 区点击或键盘打开）；未传 `pressed` 时按钮无 `aria-pressed` 输出（正确行为，随记）
4. **NumberInput** 以 `value ?? ""` 受控，未传 value 时输入不回显（输入即被重置为空串），仅回调内可读到输入值
5. **Checkbox** label 热区点击会触发两次 onClick/onChange（label 自身 handler + 浏览器 label 激活转发到内部 input 后冒泡），接入方需注意去重
6. **Button** icon-only 形态无 aria-label，可访问名称依赖使用方传入；组件无 loading prop（需求清单中「loading 态」不存在该形态）
7. **Input/Checkbox** disabled 下 React 仅拦截鼠标事件，change 类事件仍派发（行为如实记录）

### 豁免清单

- 无模块级豁免：10 个目标 UI 模块全部 Lines ≥60%（最低 tile 66.1%）
- 文件级未覆盖项：`tile/index.tsx`（0%，约 10 行的桶/入口形态）、`tile/note.tsx`（0%，6 行）、`tile/audio.tsx` 373-376 行（canvas ctx 为空的守卫分支，jsdom 无真实 canvas）、`settings/audio.tsx` mediaDevices 枚举分支（jsdom 未实现 mediaDevices，组件 try/catch 兜底路径已测）、controller 模块整体（不在本批清单，依赖 getUserMedia/JSB）

### 复现

```bash
pnpm run test:coverage   # vitest run --coverage；聚合数据源 coverage/coverage-summary.json
```
