//! LayoutCompute 纯计算分支单测（node 环境，无 DOM）
//! 运行：npx vitest run components/layout/engine/__tests__/compute.test.ts
//! 覆盖：无效输入兜底、全屏回退链、grid 行列推导（方正/填充率/移动端特殊规则）、
//!       分页边界（超页 clamp / 隐藏节点）、focus 布局（desktop / mobile、fixedSize
//!       两套 rail 尺寸推导、rail 不可见实体）、focusEntity 失效回退 grid、样式表注入
//! 注意：Map 迭代一律 Array.from（仓库既有约定）

import { describe, expect, it } from "vitest";
import { LayoutCompute } from "../compute";
import type { ComputeConfig } from "../compute";
import type { LayoutEntity, LayoutNode } from "../../types";
import { Areas, DeviceTypes, LayoutTypes } from "../../types";

const ent = (id: string): LayoutEntity => ({ id, label: id });
const ents = (n: number, prefix = "e"): LayoutEntity[] =>
  Array.from({ length: n }, (_, i) => ent(`${prefix}${i + 1}`));

/** 默认桌面配置（1280×720，grid，pageSize 6） */
const buildConfig = (overrides: Partial<ComputeConfig> = {}): ComputeConfig => ({
  entities: ents(6),
  width: 1280,
  height: 720,
  focusEntity: null,
  fullScreen: false,
  fullScreenEntity: null,
  deviceType: DeviceTypes.Desktop,
  layoutType: LayoutTypes.Grid,
  pageSize: 6,
  page: 1,
  railWidth: 220,
  railHeight: 140,
  fixedSize: false,
  gridFixedSize: false,
  aspectRatio: { w: 16, h: 9 },
  smart: true,
  ...overrides,
});

const idsOf = (nodes: Map<string, LayoutNode>): string[] =>
  Array.from(nodes.keys());
const visibleIds = (nodes: Map<string, LayoutNode>): string[] =>
  Array.from(nodes.values())
    .filter((n) => !n.hidden)
    .map((n) => n.entity.id);
const nodeOf = (nodes: Map<string, LayoutNode>, id: string): LayoutNode =>
  nodes.get(id)!;

describe("LayoutCompute / 无效输入兜底", () => {
  it("容器宽高非正或实体为空时返回空布局", () => {
    expect(LayoutCompute.compute(buildConfig({ width: 0 }))).toEqual(new Map());
    expect(LayoutCompute.compute(buildConfig({ height: 0 }))).toEqual(new Map());
    expect(LayoutCompute.compute(buildConfig({ width: -10 }))).toEqual(new Map());
    expect(LayoutCompute.compute(buildConfig({ entities: [] }))).toEqual(new Map());
  });

  it("fixedSize=true 且容器尺寸无效时回退默认 16:9 宽高比（不抛错）", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({ width: 1, height: 1, fixedSize: true, gridFixedSize: true }),
    );
    // 极小容器仍产出节点（节点数 = 实体数）
    expect(nodes.size).toBe(6);
  });
});

describe("LayoutCompute / 全屏", () => {
  it("全屏节点占满容器，仅一个 main 节点", () => {
    const entities = ents(4);
    const nodes = LayoutCompute.compute(
      buildConfig({ entities, fullScreen: true }),
    );
    expect(nodes.size).toBe(1);
    const node = nodeOf(nodes, "e1");
    expect(node.area).toBe(Areas.Main);
    expect(node.isFocus).toBe(true);
    expect(node.width).toBe(1280);
    expect(node.height).toBe(720);
    expect(node.page).toBe(1);
  });

  it("回退链：fullScreenEntity > focusEntity > 当前页首个", () => {
    const entities = ents(8);
    // fullScreenEntity 优先
    const byFullScreen = LayoutCompute.compute(
      buildConfig({
        entities,
        fullScreen: true,
        focusEntity: entities[1],
        fullScreenEntity: entities[3],
        page: 2,
      }),
    );
    expect(idsOf(byFullScreen)).toEqual(["e4"]);

    // 无 fullScreenEntity 时用 focusEntity
    const byFocus = LayoutCompute.compute(
      buildConfig({ entities, fullScreen: true, focusEntity: entities[1] }),
    );
    expect(idsOf(byFocus)).toEqual(["e2"]);

    // 都没有时用当前页首个（page 2 → 第 7 个）
    const byPage = LayoutCompute.compute(
      buildConfig({ entities, fullScreen: true, page: 2, pageSize: 6 }),
    );
    expect(idsOf(byPage)).toEqual(["e7"]);
  });

  it("全屏时 totalPages 恒为 1", () => {
    expect(LayoutCompute.totalPages(ents(30), 6, 1, true, null)).toBe(1);
  });
});

describe("LayoutCompute / grid 布局", () => {
  it("单实体占满整个容器", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({ entities: [ent("only")] }),
    );
    const node = nodeOf(nodes, "only");
    expect(node.width).toBe(1280);
    expect(node.height).toBe(720);
    expect(node.x).toBe(0);
    expect(node.y).toBe(0);
  });

  it("6 实体非固定比例：宽容器选 3×2，间距 4px，均分无偏移", () => {
    const nodes = LayoutCompute.compute(buildConfig());
    expect(visibleIds(nodes)).toHaveLength(6);
    const n1 = nodeOf(nodes, "e1");
    // 3 列 2 行：cell 424×358，gap 4
    expect(n1.width).toBeCloseTo(424, 6);
    expect(n1.height).toBeCloseTo(358, 6);
    expect(n1.x).toBe(0);
    expect(nodeOf(nodes, "e2").x).toBeCloseTo(428, 6);
    expect(nodeOf(nodes, "e4").y).toBeCloseTo(362, 6);
    // 容器右下角不越界
    const last = nodeOf(nodes, "e6");
    expect(last.x + last.width).toBeCloseTo(1280, 6);
    expect(last.y + last.height).toBeCloseTo(720, 6);
  });

  it("4 实体选 2×2（最方正）", () => {
    const nodes = LayoutCompute.compute(buildConfig({ entities: ents(4) }));
    const n1 = nodeOf(nodes, "e1");
    expect(n1.width).toBeCloseTo(638, 6);
    expect(n1.height).toBeCloseTo(358, 6);
  });

  it("高容器优先多行：5 实体在竖形容器选 2 列", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(5),
        width: 720,
        height: 1280,
      }),
    );
    const n1 = nodeOf(nodes, "e1");
    // 2 列 3 行：cell (720-4)/2=358 × (1280-8)/3=424
    expect(n1.width).toBeCloseTo(358, 6);
    expect(n1.height).toBeCloseTo(424, 6);
  });

  it("gridFixedSize=true：单元格保持宽高比且网格在容器内居中", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(6),
        gridFixedSize: true,
        aspectRatio: { w: 16, h: 9 },
      }),
    );
    const list = Array.from(nodes.values());
    for (const node of list) {
      // 每个单元格维持 16:9
      expect(node.width / node.height).toBeCloseTo(16 / 9, 6);
    }
    // 网格整体居中：首列 x 偏移 = 末列右侧留白
    const minX = Math.min(...list.map((n) => n.x));
    const maxX = Math.max(...list.map((n) => n.x + n.width));
    expect(1280 - maxX).toBeCloseTo(minX, 6);
    // 不超出容器
    expect(minX).toBeGreaterThanOrEqual(0);
    expect(maxX).toBeLessThanOrEqual(1280);
  });

  it("移动端 2 实体竖屏排 1 列 2 行", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(2),
        deviceType: DeviceTypes.Mobile,
        width: 375,
        height: 667,
        pageSize: 3,
      }),
    );
    const n1 = nodeOf(nodes, "e1");
    const n2 = nodeOf(nodes, "e2");
    expect(n1.width).toBe(375);
    expect(n1.height).toBeCloseTo((667 - 4) / 2, 6);
    expect(n2.y).toBeGreaterThan(n1.y);
  });

  it("移动端 2 实体横屏排 2 列 1 行", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(2),
        deviceType: DeviceTypes.Mobile,
        width: 667,
        height: 375,
        pageSize: 3,
      }),
    );
    const n1 = nodeOf(nodes, "e1");
    const n2 = nodeOf(nodes, "e2");
    expect(n2.x).toBeGreaterThan(n1.x);
    expect(n2.y).toBe(n1.y);
  });

  it("移动端 4 实体固定 2×2", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(4),
        deviceType: DeviceTypes.Mobile,
        width: 375,
        height: 667,
        pageSize: 3,
      }),
    );
    // 2×2：cell (375-4)/2 × (667-4)/2
    expect(nodeOf(nodes, "e1").width).toBeCloseTo(185.5, 6);
    expect(nodeOf(nodes, "e1").height).toBeCloseTo(331.5, 6);
    expect(nodeOf(nodes, "e3").y).toBeGreaterThan(nodeOf(nodes, "e1").y);
  });

  it("极小容器：扣除间距后可用空间为负也不抛错、节点齐全", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({ entities: ents(4), width: 2, height: 2 }),
    );
    expect(nodes.size).toBe(4);
    // 单元尺寸为负值（间距大于容器），仅验证计算不崩溃
    expect(nodeOf(nodes, "e1").width).toBeLessThan(0);
  });
});

describe("LayoutCompute / 分页", () => {
  it("超出 pageSize 的实体输出隐藏节点（0 尺寸、当前页码）", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({ entities: ents(7), page: 1 }),
    );
    expect(visibleIds(nodes)).toHaveLength(6);
    const hidden = nodeOf(nodes, "e7");
    expect(hidden.hidden).toBe(true);
    expect(hidden.width).toBe(0);
    expect(hidden.height).toBe(0);
    expect(hidden.page).toBe(1);
    expect(hidden.area).toBe(Areas.Grid);
  });

  it("getEntitiesForCurrentPage：page 越界双向 clamp", () => {
    const entities = ents(12);
    // page 99 → clamp 到末页（第 2 页）
    const tail = LayoutCompute.getEntitiesForCurrentPage(entities, 6, 99);
    expect(tail.map((e) => e.id)).toEqual(["e7", "e8", "e9", "e10", "e11", "e12"]);
    // page 0 → clamp 到首页
    const head = LayoutCompute.getEntitiesForCurrentPage(entities, 6, 0);
    expect(head[0].id).toBe("e1");
    // 空实体返回空数组
    expect(LayoutCompute.getEntitiesForCurrentPage([], 6, 1)).toEqual([]);
  });

  it("totalPages：常规 / focus 模式（rail 每页 pageSize-1）/ 空实体", () => {
    expect(LayoutCompute.totalPages(ents(12), 6, 1, false, null)).toBe(2);
    expect(LayoutCompute.totalPages(ents(13), 6, 1, false, null)).toBe(3);
    // focus：排除 focus 实体后按 pageSize-1 分页
    expect(
      LayoutCompute.totalPages(ents(11), 6, 1, false, ent("e1")),
    ).toBe(2);
    expect(LayoutCompute.totalPages([], 6, 1, false, null)).toBe(1);
  });

  it("翻页切换可见集合（page 2 显示第 7-12 个）", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({ entities: ents(12), page: 2 }),
    );
    expect(visibleIds(nodes)).toEqual([
      "e7", "e8", "e9", "e10", "e11", "e12",
    ]);
    // 第 1 页实体为隐藏节点
    expect(nodeOf(nodes, "e1").hidden).toBe(true);
  });
});

describe("LayoutCompute / focus 布局（desktop）", () => {
  it("非固定比例：rail 宽 = railWidth，高度均分，主区占剩余宽度", () => {
    const entities = ents(8);
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities,
        layoutType: LayoutTypes.Focus,
        focusEntity: entities[0],
        fixedSize: false,
        railWidth: 220,
        pageSize: 6,
        page: 1,
      }),
    );
    // rail 可见 5 个（pageSize-1），e7/e8 隐藏
    expect(visibleIds(nodes)).toEqual(["e1", "e2", "e3", "e4", "e5", "e6"]);
    const main = nodeOf(nodes, "e1");
    expect(main.area).toBe(Areas.Main);
    expect(main.isFocus).toBe(true);
    expect(main.x).toBe(224); // railWidth 220 + gap 4
    expect(main.width).toBe(1056); // 1280 - 220 - 4
    expect(main.height).toBe(720);
    const rail1 = nodeOf(nodes, "e2");
    expect(rail1.area).toBe(Areas.Rail);
    expect(rail1.width).toBe(220);
    expect(rail1.height).toBeCloseTo((720 - 4 * 4) / 5, 6);
    expect(rail1.x).toBe(0);
    // 不可见 rail 实体：0 尺寸隐藏节点
    const hidden = nodeOf(nodes, "e7");
    expect(hidden.hidden).toBe(true);
    expect(hidden.area).toBe(Areas.Rail);
  });

  it("固定比例：rail 宽度由高度推导，上限为容器 1/4", () => {
    const entities = ents(8);
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities,
        layoutType: LayoutTypes.Focus,
        focusEntity: entities[0],
        fixedSize: true,
        railWidth: 220,
        pageSize: 6,
        aspectRatio: { w: 16, h: 9 },
      }),
    );
    // derivedRailHeight = (720 - 4*4)/5 = 140.8 → 宽 140.8*16/9 ≈ 250.31，
    // 低于 maxRailWidth 320 → 取推导值
    const rail1 = nodeOf(nodes, "e2");
    const expectedRailWidth = ((720 - 16) / 5) * (16 / 9);
    expect(rail1.width).toBeCloseTo(expectedRailWidth, 6);
    expect(rail1.width).toBeLessThanOrEqual(320);
  });

  it("固定比例：railItemCount=1 时 rail 宽度触顶容器 1/4", () => {
    const entities = ents(4);
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities,
        layoutType: LayoutTypes.Focus,
        focusEntity: entities[0],
        fixedSize: true,
        railWidth: 220,
        pageSize: 2,
        aspectRatio: { w: 16, h: 9 },
      }),
    );
    // 1 个 rail 项：高度 720 → 推导宽 1280 → 上限 320
    const rail1 = nodeOf(nodes, "e2");
    expect(rail1.width).toBeCloseTo(320, 6);
    expect(rail1.height).toBe(720);
    // 主区宽度 = 1280 - 320 - 4
    expect(nodeOf(nodes, "e1").width).toBeCloseTo(956, 6);
  });

  it("railWidth 优先级高于 1/4 上限", () => {
    const entities = ents(4);
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities,
        layoutType: LayoutTypes.Focus,
        focusEntity: entities[0],
        fixedSize: true,
        railWidth: 400,
        pageSize: 2,
        aspectRatio: { w: 16, h: 9 },
      }),
    );
    expect(nodeOf(nodes, "e2").width).toBeCloseTo(400, 6);
    expect(nodeOf(nodes, "e1").width).toBeCloseTo(1280 - 400 - 4, 6);
  });

  it("仅聚焦实体时主区占满，其余隐藏 rail 节点兜底", () => {
    const entities = [ent("only")];
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities,
        layoutType: LayoutTypes.Focus,
        focusEntity: entities[0],
      }),
    );
    expect(nodes.size).toBe(1);
    const main = nodeOf(nodes, "only");
    expect(main.area).toBe(Areas.Main);
    expect(main.width).toBe(1280);
    expect(main.height).toBe(720);
  });
});

describe("LayoutCompute / focus 布局（mobile）", () => {
  const mobileConfig = (overrides: Partial<ComputeConfig> = {}): ComputeConfig =>
    buildConfig({
      entities: ents(6),
      deviceType: DeviceTypes.Mobile,
      width: 375,
      height: 667,
      pageSize: 4,
      railHeight: 140,
      aspectRatio: { w: 9, h: 16 },
      layoutType: LayoutTypes.Focus,
      focusEntity: ents(6)[0],
      ...overrides,
    });

  it("非固定比例：rail 高 = railHeight，宽度按 railPageSize 均分，main 在上", () => {
    const nodes = LayoutCompute.compute(mobileConfig({ fixedSize: false }));
    // rail 可见 3 个（pageSize-1），e5/e6 隐藏
    expect(visibleIds(nodes)).toEqual(["e1", "e2", "e3", "e4"]);
    const main = nodeOf(nodes, "e1");
    expect(main.area).toBe(Areas.Main);
    expect(main.width).toBe(375);
    expect(main.height).toBeCloseTo(667 - 140 - 4, 6);
    const rail1 = nodeOf(nodes, "e2");
    expect(rail1.width).toBeCloseTo((375 - 4 * 2) / 3, 6);
    expect(rail1.height).toBe(140);
    expect(rail1.y).toBeCloseTo(667 - 140, 6); // mainHeight + gap
    expect(rail1.x).toBe(0);
    expect(nodeOf(nodes, "e3").x).toBeGreaterThan(rail1.x);
    const hidden = nodeOf(nodes, "e6");
    expect(hidden.hidden).toBe(true);
    expect(hidden.area).toBe(Areas.Rail);
  });

  it("固定比例：rail 高度由宽度推导，上限为容器 1/4，下限为 railHeight", () => {
    const nodes = LayoutCompute.compute(mobileConfig({ fixedSize: true }));
    const rail1 = nodeOf(nodes, "e2");
    // railItemWidth=(375-8)/3≈122.33 → 推导高 122.33*16/9≈217.5 > maxRailHeight 166.75 → 取上限
    expect(rail1.height).toBeCloseTo(166.75, 2);
    expect(rail1.height).toBeLessThanOrEqual(667 / 4);
    // main 高度 = 667 - rail - gap
    expect(nodeOf(nodes, "e1").height).toBeCloseTo(667 - 166.75 - 4, 2);
  });
});

describe("LayoutCompute / focusEntity 校验与样式表", () => {
  it("focusEntity 不在实体列表中时回退 grid 布局", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(6),
        layoutType: LayoutTypes.Focus,
        focusEntity: ent("ghost"),
      }),
    );
    for (const node of Array.from(nodes.values())) {
      expect(node.area).toBe(Areas.Grid);
      expect(node.isFocus).toBe(false);
    }
  });

  it("focusEntity 命中时所有实体均有节点且 styleSheet 注入", () => {
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: ents(3),
        layoutType: LayoutTypes.Focus,
        focusEntity: ent("e2"),
      }),
      (node) => ({ position: "absolute", opacity: node.hidden ? 0 : 1 }),
    );
    expect(idsOf(nodes).sort()).toEqual(["e1", "e2", "e3"]);
    for (const node of Array.from(nodes.values())) {
      expect(node.styleSheet).toEqual({
        position: "absolute",
        opacity: node.hidden ? 0 : 1,
      });
    }
  });

  it("isSameEntity 语义：同 id 即视为同一实体（source/category 差异不影响）", () => {
    const a: LayoutEntity = { id: "e1", source: "camera", category: "participant" };
    const b: LayoutEntity = { id: "e1", source: "screen_share", category: "custom" };
    const nodes = LayoutCompute.compute(
      buildConfig({
        entities: [a, ent("e2")],
        layoutType: LayoutTypes.Focus,
        focusEntity: b,
      }),
    );
    // e1 被识别为 focus 实体（对象不同但 id 相同）
    expect(nodeOf(nodes, "e1").isFocus).toBe(true);
  });
});
