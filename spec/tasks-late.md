# 后期任务清单（第 10-15 周）

> 对应 [plan.md](./plan.md) 后期阶段。优先级：P0=必须 / P1=重要 / P2=可选

## W10-11：业务层扩展

> 10.1 Classroom / 10.2 LiveStream 已移除（业务层组合，非组件库职责）。
> 白板协作与远程协作的技术选型见 [collab-survey.md](../.trae/documents/collab-survey.md)：白板同步 = Yjs（CRDT）；传输 = 注入式 CollabTransport（DataChannel unreliable 控制流 + reliable 状态流）；统一二进制/JSON envelope。

| # | 任务 | 涉及文件 | 验收标准 | 优先级 |
|---|------|----------|----------|--------|
| 10.3a ✅ | 协作基座 `CollabTransport` | `components/collab/` | Transport 接口 + envelope 编解码（二进制/JSON）+ seq/ack；内存通道单测 | P0 |
| 10.3b ✅ | Yjs 桥 | `components/collab/yjs.ts` | doc update / awareness 桥接到 Transport；REMOTE_ORIGIN 回环防护 | P0 |
| 10.3c ✅ | 白板协作化 | `components/whiteboard/` | Y.Array 模型；UndoManager 撤销；远程光标（归一化坐标）；不传 collab 行为不变 | P0 |

## W12-13：远程协作

| # | 任务 | 涉及文件 | 验收标准 | 优先级 |
|---|------|----------|----------|--------|
| 12.1 ✅ | `RemoteSupport` 远程支持 | `components/remote-support/`（新建） | ScreenShare + MouseMapper + AnnotationLayer 组合 | P1 |
| 12.2 ✅ | `MouseMapper` 鼠标映射 | `components/remote-support/mouse.tsx` | PointerEvent 捕获、0-1 归一化坐标、unreliable 二进制帧（latest-wins 节流）；**走 CollabTransport 的 Pointer envelope 直传，不经 Yjs**（控制流是瞬时动作非状态，需可丢帧低延迟） | P1 |
| 12.3 ✅ | `AnnotationLayer` 标注层 | `components/remote-support/annotation.tsx` | **Yjs**：Y.Array\<Annotation\> + UndoManager（复用 collab 基座 yjs-update envelope）；多人分层按 awareness identity；光标展示走 awareness | P1 |
| 12.4 | `EffectsLayer` 特效层 | `components/effects/`（新建） | 虚拟背景（MediaPipe/TensorFlow）、美颜、滤镜（WebGL） | P2（暂缓） |

## W14：工程质量

> **2026-12 范围调整**：14.3 移动端适配暂缓（用户决策——组件库当前面向桌面端会议场景，触控适配延后）。
> 14.2 的 iframe 沙箱依赖 W3.1 Tile.Iframe（原为空文件），本次一并实现。

| # | 任务 | 涉及文件 | 验收标准 | 优先级 |
|---|------|----------|----------|--------|
| 14.1 ✅ | 无障碍 | 全局组件 | 键盘导航、aria 属性、高对比度、字体缩放 | P1（Dropdown/Select/Trigger aria+键盘、Slider aria-orientation、WhiteboardTool toolbar、global.scss focus-visible；文档页实测通过） |
| 14.2 ✅ | 安全 | `components/tile/iframe.tsx` 等 | CSP 支持、iframe 沙箱、XSS 防护（输入转义） | P1（Tile.Iframe 实现：src 协议白名单、sandbox 危险组合警告、postMessage 双向 origin 白名单校验、visible 卸载懒加载） |
| 14.3 | 移动端适配 | 全局 | 触控手势、iOS Safari / Android Chrome 兼容 | P1（**暂缓**，用户决策） |
| 14.4 ✅ | 测试覆盖率 | `**/__tests__/` | 核心逻辑 >80%、UI >60%；Benchmark 报告 | P1（coverage-v8 已接入；核心逻辑：std 85.7/collab 96.4/compute 97.5/collabShapes 100/annotationShapes 88.4；UI 10 模块全部 ≥60%：dropdown 87.9/select 91.7/trigger 89.4/slider·button·input·checkbox·tag 100/settings 95.6/tile 66.1；总体 21%→56.3%；报告见 [coverage-baseline.md](./coverage-baseline.md)） |

## W15：发布

| # | 任务 | 涉及文件 | 验收标准 | 优先级 |
|---|------|----------|----------|--------|
| 15.1 | npm 发布流程 | `package.json`、`.github/workflows/` | 发布脚本、CI/CD 自动化、changelog 规范 | P0 |
| 15.2 | dumi 文档补全 | `docs/**` | 全部组件文档齐备、demo 可运行 | P0 |
| 15.3 | v1.0 发布 | 全局 | 版本打标、发布验证、README 更新 | P0 |
