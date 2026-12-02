//! LayoutCache LRU 缓存单测（node 环境，无 DOM）
//! 运行：npx vitest run components/layout/engine/__tests__/cache.test.ts
//! 覆盖：缓存键生成、命中/未命中统计、LRU 淘汰（访问续命）、拓扑最近条目查找、
//!       尺寸快速推导（含无效原始尺寸防护）、clear 重置

import { describe, expect, it, vi } from "vitest";
import { LayoutCache } from "../cache";
import type { LayoutEntity, LayoutNode } from "../../types";
import { LayoutTypes } from "../../types";

const keyOf = (overrides: Record<string, unknown> = {}) => ({
  entityCount: 6,
  layoutType: LayoutTypes.Grid as typeof LayoutTypes.Grid,
  pageSize: 6,
  deviceType: "desktop" as const,
  fullScreen: false,
  width: 1280,
  height: 720,
  ...overrides,
});

/** 依据 id 生成最小布局节点表 */
const nodesOf = (ids: string[]): Map<string, LayoutNode<LayoutEntity>> => {
  const map = new Map<string, LayoutNode<LayoutEntity>>();
  for (const id of ids) {
    map.set(id, {
      entity: { id },
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      area: "grid",
      page: 1,
      isFocus: false,
      zIndex: 1,
      hidden: false,
    });
  }
  return map;
};

describe("LayoutCache / 缓存键", () => {
  it("generateKey：拓扑五元组，不含尺寸", () => {
    expect(LayoutCache.generateKey(keyOf())).toBe("6_grid_6_desktop_false");
  });

  it("generateFullKey：拓扑键 + 取整后的宽高", () => {
    expect(LayoutCache.generateFullKey(keyOf())).toBe("6_grid_6_desktop_false_1280_720");
    // 小数尺寸取整：1280.4 / 719.6 → 1280_720（同键命中）
    expect(
      LayoutCache.generateFullKey(keyOf({ width: 1280.4, height: 719.6 })),
    ).toBe("6_grid_6_desktop_false_1280_720");
  });
});

describe("LayoutCache / get / set / stats", () => {
  it("未命中返回 null，set 后命中并返回同一节点表", () => {
    const cache = new LayoutCache();
    const key = keyOf();
    expect(cache.get(key)).toBeNull();

    const nodes = nodesOf(["a", "b"]);
    cache.set(key, nodes);
    expect(cache.get(key)).toBe(nodes);

    const stats = cache.getStats();
    expect(stats.hits).toBe(1);
    expect(stats.misses).toBe(1);
    expect(stats.size).toBe(1);
  });

  it("不同尺寸 / 拓扑视为不同键", () => {
    const cache = new LayoutCache();
    cache.set(keyOf(), nodesOf(["a"]));
    expect(cache.get(keyOf({ width: 1000 }))).toBeNull();
    expect(cache.get(keyOf({ fullScreen: true }))).toBeNull();
    expect(cache.get(keyOf({ entityCount: 7 }))).toBeNull();
    expect(cache.getStats().size).toBe(1);
  });
});

describe("LayoutCache / LRU 淘汰", () => {
  it("超过 maxEntries 时淘汰最久未访问条目，get 访问可续命", () => {
    // LRU 以 Date.now()（毫秒精度）比较访问时间，用 fake timers 保证时间步进确定
    vi.useFakeTimers();
    const t0 = Date.now();
    const cache = new LayoutCache(2);

    vi.setSystemTime(t0);
    cache.set(keyOf({ width: 100 }), nodesOf(["a"]));
    vi.setSystemTime(t0 + 1);
    cache.set(keyOf({ width: 200 }), nodesOf(["b"]));
    // 访问 a：a 成为最近使用
    vi.setSystemTime(t0 + 2);
    cache.get(keyOf({ width: 100 }));
    vi.setSystemTime(t0 + 3);
    cache.set(keyOf({ width: 300 }), nodesOf(["c"]));
    // b（最久未使用）被淘汰，a 保留
    expect(cache.get(keyOf({ width: 100 }))).not.toBeNull();
    expect(cache.get(keyOf({ width: 200 }))).toBeNull();
    expect(cache.get(keyOf({ width: 300 }))).not.toBeNull();
    expect(cache.getStats().size).toBe(2);

    vi.useRealTimers();
  });

  it("覆盖已有键不触发淘汰", () => {
    const cache = new LayoutCache(2);
    cache.set(keyOf({ width: 100 }), nodesOf(["a"]));
    cache.set(keyOf({ width: 200 }), nodesOf(["b"]));
    cache.set(keyOf({ width: 100 }), nodesOf(["a2"])); // 同键覆盖
    expect(cache.getStats().size).toBe(2);
    expect(cache.get(keyOf({ width: 100 }))!.get("a2")).toBeDefined();
  });
});

describe("LayoutCache / findNearest", () => {
  it("同拓扑下返回欧氏距离最近的尺寸条目，异构拓扑不参与", () => {
    const cache = new LayoutCache();
    cache.set(keyOf({ width: 1000, height: 500 }), nodesOf(["near1"]));
    cache.set(keyOf({ width: 1200, height: 600 }), nodesOf(["near2"]));
    // 不同拓扑（fullScreen）：不应干扰查找
    cache.set(keyOf({ fullScreen: true, width: 1100, height: 550 }), nodesOf(["x"]));

    const nearest = cache.findNearest(keyOf({ width: 1180, height: 580 }));
    expect(nearest).not.toBeNull();
    // 距离：(20² + 20²)^0.5 < (180² + 80²)^0.5 → near2
    expect(nearest!.nodes.get("near2")).toBeDefined();
  });

  it("无同拓扑条目时返回 null", () => {
    const cache = new LayoutCache();
    cache.set(keyOf({ fullScreen: true }), nodesOf(["x"]));
    expect(cache.findNearest(keyOf())).toBeNull();
  });
});

describe("LayoutCache / deriveNodeSizes", () => {
  it("按容器比例缩放节点坐标与尺寸", () => {
    const cached = nodesOf(["a"]);
    const node = cached.get("a")!;
    node.x = 100;
    node.y = 50;
    node.width = 200;
    node.height = 100;

    const derived = LayoutCache.deriveNodeSizes(cached, {
      originalWidth: 1000,
      originalHeight: 500,
      targetWidth: 500,
      targetHeight: 250,
    });
    const d = derived.get("a")!;
    expect(d.x).toBeCloseTo(50, 6);
    expect(d.y).toBeCloseTo(25, 6);
    expect(d.width).toBeCloseTo(100, 6);
    expect(d.height).toBeCloseTo(50, 6);
  });

  it("原始尺寸非正时原样返回（不缩放不产生 NaN）", () => {
    const cached = nodesOf(["a"]);
    const derived = LayoutCache.deriveNodeSizes(cached, {
      originalWidth: 0,
      originalHeight: 500,
      targetWidth: 500,
      targetHeight: 250,
    });
    expect(derived).toBe(cached);
    expect(derived.get("a")!.width).toBe(100);
  });
});

describe("LayoutCache / clear", () => {
  it("清空条目并重置统计", () => {
    const cache = new LayoutCache();
    const key = keyOf();
    cache.get(key); // miss
    cache.set(key, nodesOf(["a"]));
    cache.get(key); // hit
    expect(cache.getStats().hits).toBe(1);

    cache.clear();
    expect(cache.getStats()).toEqual({ hits: 0, misses: 0, derivations: 0, size: 0 });
  });
});
