//! 布局渲染测试（组件级）
//! 运行：npx vitest run components/layout/__tests__/layout.test.tsx
//! 覆盖：Page 场景下 Layout + useEngine + Engine 的端到端行为
//!       （初始渲染 / 聚焦 / 全屏 / 增删实体 / 分页 / 设备切换 / 动画选项 / 卸载清理）
//! 场景来源：Page 场景组件位于 ../demo.tsx（与 docs/layout/overview.md demo 共用，
//!           该文件不含 vitest 依赖——曾因测试文件被 dumi demo 引用导致浏览器运行时错误）。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           jsdom 无 ResizeObserver，注入 no-op stub；jsdom 容器 rect 全 0，
//!           stub getBoundingClientRect 提供固定舞台尺寸（1280×720），均为测试环境适配。

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Page } from "../demo";

// ==================== 测试环境适配 ====================

// ==================== 测试环境适配 ====================

/** jsdom 无 ResizeObserver：注入 no-op stub，满足引擎 watch() 的观察器构造 */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const STAGE_WIDTH = 1280;
const STAGE_HEIGHT = 720;

/** 渲染中的布局舞台（Page 内带 vauid-layout 类的容器） */
const stage = (): HTMLElement => {
  const el = document.querySelector(".vauid-layout");
  if (!el) throw new Error("布局舞台未渲染");
  return el as HTMLElement;
};

/** 当前渲染出的全部布局节点元素 */
const tiles = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-layout-entity-id]"));

/** 当前可见节点对应的实体 id（data-layout-visible 由 node.hidden 驱动） */
const visibleIds = (): string[] =>
  tiles()
    .filter((el) => el.getAttribute("data-layout-visible") === "true")
    .map((el) => el.getAttribute("data-layout-entity-id") as string);

/** 指定实体的节点元素 */
const tileOf = (id: string): HTMLElement => {
  const el = document.querySelector<HTMLElement>(
    `[data-layout-entity-id="${id}"]`,
  );
  if (!el) throw new Error(`实体 ${id} 的节点未渲染`);
  return el;
};

/** 等待引擎 init 完成（nodes 状态回流渲染出实体 1） */
const renderAndWaitReady = async () => {
  render(<Page />);
  await waitFor(() => expect(tileOf("1").textContent).toContain("1号Track"));
};

describe("Layout 渲染（useEngine + Engine 端到端）", () => {
  beforeEach(() => {
    // ResizeObserver stub 需先于引擎 watch()（useEffect 内构造）就位
    (globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;
    // jsdom 布局为 0 尺寸：为舞台容器提供固定尺寸，引擎据此计算桌面端布局
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: STAGE_WIDTH,
          bottom: STAGE_HEIGHT,
          width: this.classList.contains("vauid-layout")
            ? STAGE_WIDTH
            : STAGE_WIDTH / 2,
          height: this.classList.contains("vauid-layout")
            ? STAGE_HEIGHT
            : STAGE_HEIGHT / 2,
          toJSON: () => ({}),
        } as DOMRect;
      });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (globalThis as Record<string, unknown>).ResizeObserver;
  });

  it("init 完成后渲染 3 个 grid 节点，实体内容与悬浮层名称一致", async () => {
    await renderAndWaitReady();

    expect(tiles()).toHaveLength(3);
    expect(visibleIds()).toEqual(["1", "2", "3"]);
    for (const el of tiles()) {
      expect(el.getAttribute("data-layout-area")).toBe("grid");
    }
    // 悬浮层左下角用户名取 node.entity.label
    expect(document.body.textContent).toContain("1号Track");
  });

  it("点击 tile「设置为focus」进入焦点布局：主区 + 缩略区；「取消focus」回到网格", async () => {
    await renderAndWaitReady();

    fireEvent.click(screen.getAllByText("设置为focus")[0]);
    expect(tileOf("1").getAttribute("data-layout-area")).toBe("main");
    expect(tileOf("2").getAttribute("data-layout-area")).toBe("rail");
    expect(tileOf("3").getAttribute("data-layout-area")).toBe("rail");
    expect(visibleIds()).toEqual(["1", "2", "3"]);

    fireEvent.click(screen.getByText("取消focus"));
    for (const el of tiles()) {
      expect(el.getAttribute("data-layout-area")).toBe("grid");
    }
  });

  it("全屏 1 号后仅渲染 1 个 main 节点，退出全屏恢复 3 节点", async () => {
    await renderAndWaitReady();

    fireEvent.click(screen.getByText("全屏1号"));
    expect(tiles()).toHaveLength(1);
    expect(tileOf("1").getAttribute("data-layout-area")).toBe("main");

    fireEvent.click(screen.getByText("退出全屏"));
    expect(tiles()).toHaveLength(3);
    expect(visibleIds()).toEqual(["1", "2", "3"]);
  });

  it("增加 / 删除 Track 实时同步节点数量", async () => {
    await renderAndWaitReady();

    fireEvent.click(screen.getByText("增加Track"));
    expect(tiles()).toHaveLength(4);
    expect(tileOf("4").textContent).toContain("4号Track");

    fireEvent.click(screen.getByText("增加Track"));
    expect(tiles()).toHaveLength(5);

    // 删除末尾节点（不传 id 走 nodes 最后一项）
    fireEvent.click(screen.getByText("删除Track"));
    expect(tiles()).toHaveLength(4);
    expect(visibleIds()).toEqual(["1", "2", "3", "4"]);

    // 删除指定 id：点击 tile 内「设置删除Track」（避开悬浮层图标按钮）
    fireEvent.click(within(tileOf("2")).getByText("设置删除Track"));
    expect(
      visibleIds().sort(),
    ).toEqual(["1", "3", "4"]);
  });

  it("桌面端 7 实体分两页：翻页只换可见集合，实体总数不变", async () => {
    await renderAndWaitReady();

    // 7 个实体 > 桌面端默认 pageSize 6 → 总页数 2
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByText("增加Track"));
    expect(tiles()).toHaveLength(7);
    expect(visibleIds()).toHaveLength(6);

    fireEvent.click(screen.getByText("下一页"));
    expect(visibleIds()).toEqual(["7"]);
    expect(tiles()).toHaveLength(7); // 其余实体以隐藏节点存在

    fireEvent.click(screen.getByText("上一页"));
    expect(visibleIds()).toHaveLength(6);

    // 已在首页：上一页不再变化
    fireEvent.click(screen.getByText("上一页"));
    expect(visibleIds()).toHaveLength(6);
  });

  it("切换移动端后 pageSize 变为 3，翻页行为随之变化", async () => {
    await renderAndWaitReady();

    fireEvent.click(screen.getByText("增加Track"));
    fireEvent.click(screen.getByText("增加Track"));
    fireEvent.click(screen.getByText("增加Track"));
    expect(tiles()).toHaveLength(6);
    expect(visibleIds()).toHaveLength(6);

    fireEvent.click(screen.getByText("切换移动端"));
    // 移动端 pageSize 3：第 1 页可见 3 个
    expect(visibleIds()).toHaveLength(3);

    fireEvent.click(screen.getByText("下一页"));
    expect(visibleIds()).toHaveLength(3);

    fireEvent.click(screen.getByText("切换PC端"));
    expect(visibleIds()).toHaveLength(6);
  });

  it("删除全屏实体自动退出全屏并恢复网格", async () => {
    await renderAndWaitReady();

    fireEvent.click(screen.getByText("全屏1号"));
    expect(tiles()).toHaveLength(1);

    // 全屏态下 nodes 仅含全屏实体：底部「删除Track」删除的正是 1 号
    fireEvent.click(screen.getByText("删除Track"));
    // 全屏清除 → 恢复进入全屏前的 grid 布局，剩余实体 2、3（DOM 顺序经 keyed diff 重排，按集合断言）
    expect(
      tiles()
        .map((el) => el.getAttribute("data-layout-entity-id"))
        .sort(),
    ).toEqual(["2", "3"]);
    expect(tileOf("2").getAttribute("data-layout-area")).toBe("grid");
  });

  it("动画选项切换不改变节点几何，仅样式表 transition 变化", async () => {
    await renderAndWaitReady();

    const before = tileOf("1").style.transition;
    expect(before).toContain("opacity"); // 默认 enableFlip 只过渡 opacity

    fireEvent.click(screen.getByText("正常动画"));
    expect(tileOf("1").style.transition).toContain("transform");
    expect(tileOf("1").style.transition).not.toBe(before);

    fireEvent.click(screen.getByText("默认动画"));
    expect(tileOf("1").style.transition).toContain("opacity");
  });

  it("卸载时销毁自建引擎且不抛错", async () => {
    const { unmount } = render(<Page />);
    await waitFor(() => expect(document.querySelectorAll("[data-layout-entity-id]").length).toBe(3));
    expect(() => act(() => unmount())).not.toThrow();
  });
});
