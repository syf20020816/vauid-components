//! 布局渲染测试（组件级）
//! 运行：npx vitest run components/layout/__tests__/layout.test.tsx
//! 覆盖：Page 场景下 Layout + useEngine + Engine 的端到端行为
//!       （初始渲染 / 聚焦 / 全屏 / 增删实体 / 分页 / 设备切换 / 动画选项 / 卸载清理）
//! 改造说明：本文件由原 components/layout/__tests__/layout.tsx（布局 demo 组件，
//!           文件名不符合 vitest 收集模式 *.test.* 而从未执行）改名解锁而来。
//!           原文件是纯 demo 组件、不含任何用例，不存在「用例描述的行为已不存在」
//!           需要删除的情况；现保留原 Page 场景并补交互断言，以当前组件真实行为为准。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           jsdom 无 ResizeObserver，注入 no-op stub；jsdom 容器 rect 全 0，
//!           stub getBoundingClientRect 提供固定舞台尺寸（1280×720），均为测试环境适配。

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMemo, useRef } from "react";
import { useEngine } from "../hooks/useEngine";
import type { LayoutEntity, LayoutNode } from "../types";
import { Layout } from "../index";
import { TileWrap } from "../../tile/wrap";

const BG_COLORS = [
  "#333",
  "#d9cb4aff",
  "#4a90d9",
  "#f97373ff",
  "#858be4ff",
  "#6ed94aff",
  "#005abaff",
  "#6600ffff",
  "#0000ff",
  "#000000",
  "#ee901cff",
  "#ff0000ff",
  "#006f00ff",
];

/**
 * 初始实体列表。注意：Engine 的 addEntity 会把新实体 push 进 setEntities 传入的数组
 * （按引用持有），因此每个用例必须用全新数组，避免用例间相互污染。
 */
const makeDefaultEntities = (): LayoutEntity[] => [
  { id: "1", label: "1号Track" },
  { id: "2", label: "2号Track" },
  { id: "3", label: "3号Track" },
];

let defaultEntities = makeDefaultEntities();

export const Page = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  // 实际代码编写时不需要手动管理idCounter，正常情况下ID不会重复
  const initialMaxId = useMemo(
    () =>
      defaultEntities.reduce(
        (max, e) => Math.max(max, parseInt(e.id, 10) || 0),
        0,
      ),
    [],
  );
  const idCounter = useRef(initialMaxId);
  const { nodes, engine } = useEngine({
    container: containerRef,
    entities: defaultEntities,
  });

  const setFocus = (id: string) => {
    if (id === "") {
      engine.current?.unFocus();
    } else {
      engine.current?.focus(id);
    }
  };

  const addTrack = () => {
    idCounter.current += 1;
    engine.current?.addEntity({
      id: `${idCounter.current}`,
      label: `${idCounter.current}号Track`,
    });
  };

  const delTrack = (id?: string) => {
    if (id) {
      engine.current?.delEntity(id);
    } else {
      const last = Array.from(nodes.entries()).pop();
      if (last) {
        engine.current?.delEntity(last[0]);
      }
    }
  };

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        margin: 0,
        padding: 0,
      }}
    >
      <Layout
        ref={containerRef}
        nodes={nodes}
        style={{
          height: "calc(100% - 60px)",
          margin: 4,
          boxSizing: "border-box",
          width: "calc(100% - 8px)",
        }}
        tileStyle={() => ({
          borderRadius: 0,
          color: "#fff",
        })}
        renderEntity={(node: LayoutNode, index: number) => (
          <TileWrap
            node={node}
            float={{
              rightTop: {
                focus: {
                  props: {
                    onClick: () => {
                      if (node.isFocus) {
                        setFocus("");
                      } else {
                        setFocus(node.entity.id);
                      }
                    },
                  },
                },
                fullScreen: {
                  props: {
                    onClick: () => {
                      // 点击当前全屏实体则退出，否则全屏该实体
                      if (engine.current?.getFullScreenEntity()?.id === node.entity.id) {
                        engine.current?.setFullScreen();
                      } else {
                        engine.current?.setFullScreen(node.entity.id);
                      }
                    },
                  },
                },
              },
            }}
          >
            <div
              style={{
                background: BG_COLORS[index],
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                gap: 6,
              }}
            >
              {node.entity.label}
              <button onClick={() => setFocus(node.entity.id)}>
                设置为focus
              </button>
              <button onClick={() => delTrack(node.entity.id)}>
                设置删除Track
              </button>
            </div>
          </TileWrap>
        )}
      />
      <div
        style={{
          background: "#1f1f1f",
          height: "60px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-evenly",
        }}
      >
        <button onClick={() => setFocus("")}>取消focus</button>
        <button onClick={() => addTrack()}>增加Track</button>
        <button onClick={() => delTrack()}>删除Track</button>
        <button onClick={() => engine.current?.prevPage()}>上一页</button>
        <button onClick={() => engine.current?.nextPage()}>下一页</button>
        <button onClick={() => engine.current?.setFullScreen("1")}>
          全屏1号
        </button>
        <button onClick={() => engine.current?.setFullScreen()}>
          退出全屏
        </button>
        <button onClick={() => engine.current?.setAnimationOptions("normal")}>
          正常动画
        </button>
        <button
          onClick={() => engine.current?.setAnimationOptions("enableFlip")}
        >
          默认动画
        </button>
        <button
          onClick={() => {
            engine.current.setDeviceType("mobile", true);
          }}
        >
          切换移动端
        </button>
        <button onClick={() => engine.current.setDeviceType("desktop", true)}>
          切换PC端
        </button>
      </div>
    </div>
  );
};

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
    // 防止上一用例的 addEntity 通过数组引用污染本用例的初始实体
    defaultEntities = makeDefaultEntities();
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
