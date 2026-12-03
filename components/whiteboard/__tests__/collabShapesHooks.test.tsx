//! 白板协作数据层 React hooks 单测（useYShapes / useCollabCursors）
//! 运行：npx vitest run components/whiteboard/__tests__/collabShapesHooks.test.tsx
//! 覆盖：collabShapes.ts 中依赖 React 的区段——useYShapes 订阅回流与句柄操作、
//!       undoManager 生命周期、useCollabCursors 远端光标收集（过滤本端/无 cursor 状态）、
//!       本端 pointermove 上报节流、卸载清理
//! 说明：现有 collabShapes.test.ts 保持纯 node 语义不变，hooks 用例（需 DOM）单列本文件

// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { SHAPES_KEY, useCollabCursors, useYShapes } from "../collabShapes";
import type { PenShape, WhiteboardShape } from "../types";

const pen = (id: string, points: number[]): PenShape => ({
  id,
  type: "pen",
  penType: "pen",
  color: "#fff",
  size: 4,
  points,
});

/** 构造 Y.Array<WhiteboardShape> */
const makeYShapes = (): { doc: Y.Doc; yShapes: Y.Array<WhiteboardShape> } => {
  const doc = new Y.Doc();
  return { doc, yShapes: doc.getArray<WhiteboardShape>(SHAPES_KEY) };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useYShapes", () => {
  it("yShapes 为 null（本地模式）时返回 null 且不订阅", () => {
    const { result } = renderHook(() => useYShapes(null));
    expect(result.current).toBeNull();
    const { result: r2 } = renderHook(() => useYShapes(undefined));
    expect(r2.current).toBeNull();
  });

  it("初始快照来自 Y.Array 现有内容，句柄 add/remove/update/clear 可操作并回流", () => {
    const { yShapes } = makeYShapes();
    yShapes.push([pen("a", [0, 0, 1, 1])]);

    const { result } = renderHook(() => useYShapes(yShapes));
    expect(result.current!.shapes).toEqual([pen("a", [0, 0, 1, 1])]);

    // add → observeDeep 回流新快照
    act(() => {
      result.current!.add(pen("b", [2, 2]));
    });
    expect(result.current!.shapes.map((s) => s.id)).toEqual(["a", "b"]);

    // update → 整对象替换
    act(() => {
      result.current!.update("a", (s) =>
        s.type === "pen" ? { ...s, points: [...s.points, 1.5, 1.5] } : s,
      );
    });
    expect(result.current!.shapes[0].type === "pen" && result.current!.shapes[0].points).toEqual([
      0, 0, 1, 1, 1.5, 1.5,
    ]);

    // remove → 指定 id 删除
    act(() => {
      result.current!.remove("a");
    });
    expect(result.current!.shapes.map((s) => s.id)).toEqual(["b"]);

    // clear → 全部清空
    act(() => {
      result.current!.clear();
    });
    expect(result.current!.shapes).toEqual([]);
  });

  it("句柄操作写入真实 Y.Array（远端可读）", () => {
    const { yShapes } = makeYShapes();
    const { result } = renderHook(() => useYShapes(yShapes));
    act(() => {
      result.current!.add(pen("a", [1, 1]));
    });
    expect(yShapes.length).toBe(1);
    expect(yShapes.get(0).id).toBe("a");
  });

  it("返回 undoManager：一笔画内 add + update 合并可整体撤销", () => {
    const { yShapes } = makeYShapes();
    const { result } = renderHook(() => useYShapes(yShapes));

    act(() => {
      result.current!.add(pen("a", [0, 0]));
      result.current!.update("a", (s) =>
        s.type === "pen" ? { ...s, points: [...s.points, 1, 1] } : s,
      );
    });
    expect(result.current!.shapes).toHaveLength(1);

    act(() => {
      result.current!.undoManager.undo();
    });
    expect(result.current!.shapes).toHaveLength(0);
  });

  it("远端写入经订阅回流到快照", () => {
    const { doc, yShapes } = makeYShapes();
    const { result } = renderHook(() => useYShapes(yShapes));
    expect(result.current!.shapes).toEqual([]);

    act(() => {
      yShapes.push([pen("remote", [9, 9])]);
      // 绕开 Yjs 内部 emit 的完整元组签名：这里只模拟一次带 origin 的广播帧
      (doc.emit as (name: string, args: unknown[]) => void)(
        "update",
        [new Uint8Array(), "remote"],
      );
    });
    // observeDeep 直接由 push 触发（不需要显式 emit）
    expect(result.current!.shapes.map((s) => s.id)).toEqual(["remote"]);
  });
});

describe("useCollabCursors", () => {
  const createContainer = (): HTMLDivElement => {
    const el = document.createElement("div") as HTMLDivElement;
    Object.defineProperty(el, "getBoundingClientRect", {
      value: () => ({ left: 100, top: 50, width: 200, height: 100 }),
    });
    document.body.appendChild(el);
    return el;
  };

  const pointerMove = (el: HTMLElement, clientX: number, clientY: number) => {
    // jsdom 无 PointerEvent：MouseEvent 携带坐标即可满足 handler 读取
    el.dispatchEvent(
      new MouseEvent("pointermove", {
        clientX,
        clientY,
        bubbles: true,
      }),
    );
  };

  it("未传 awareness 时返回空数组且不绑定事件", () => {
    const el = createContainer();
    const ref = { current: el };
    const { result } = renderHook(() => useCollabCursors({ containerRef: ref }));
    expect(result.current).toEqual([]);
    el.remove();
  });

  it("收集远端光标（过滤本端与无 cursor 状态），awareness 变化即更新", () => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const el = createContainer();
    const ref = { current: el };

    const { result } = renderHook(() =>
      useCollabCursors({ awareness, containerRef: ref }),
    );
    expect(result.current).toEqual([]);

    // 模拟远端：直接写 awareness 内部 states 表（不经 setLocalState，避免动本端状态）
    const states = (
      awareness as unknown as { states: Map<number, Record<string, unknown>> }
    ).states;
    const remoteClientId = awareness.clientID + 1;
    states.set(remoteClientId, { cursor: { x: 0.5, y: 0.25, name: "远端用户" } });
    act(() => {
      awareness.emit("change", [
        { added: [remoteClientId], updated: [], removed: [] },
        "remote",
      ]);
    });
    expect(result.current).toEqual([
      { clientId: remoteClientId, x: 0.5, y: 0.25, name: "远端用户" },
    ]);

    // 远端移除光标（cursor 字段缺失）→ 从快照中消失
    states.set(remoteClientId, {});
    act(() => {
      awareness.emit("change", [
        { added: [], updated: [remoteClientId], removed: [] },
        "remote",
      ]);
    });
    expect(result.current).toEqual([]);

    el.remove();
  });

  it("本端 pointermove 节流上报归一化坐标（含用户名）", () => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const el = createContainer();
    const ref = { current: el };

    renderHook(() =>
      useCollabCursors({ awareness, name: "本端用户", containerRef: ref }),
    );

    // 第一次移动：立即上报（归一化：(200-100)/200=0.5, (100-50)/100=0.5）
    act(() => {
      pointerMove(el, 200, 100);
    });
    expect(awareness.getLocalState()?.cursor).toEqual({
      x: 0.5,
      y: 0.5,
      name: "本端用户",
    });

    // 50ms 节流窗口内的第二次移动：忽略
    act(() => {
      pointerMove(el, 120, 60);
    });
    expect(awareness.getLocalState()?.cursor).toEqual({
      x: 0.5,
      y: 0.5,
      name: "本端用户",
    });

    // 超过节流窗口：再次上报
    act(() => {
      vi.advanceTimersByTime(51);
      pointerMove(el, 150, 75);
    });
    expect(awareness.getLocalState()?.cursor).toEqual({
      x: 0.25,
      y: 0.25,
      name: "本端用户",
    });

    el.remove();
  });

  it("卸载清理：移除远端快照订阅并清空本端 cursor 字段", () => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const el = createContainer();
    const ref = { current: el };

    const { result, unmount } = renderHook(() =>
      useCollabCursors({ awareness, containerRef: ref }),
    );
    act(() => {
      pointerMove(el, 200, 100);
    });
    expect(awareness.getLocalState()?.cursor).toEqual({ x: 0.5, y: 0.5 });

    unmount();
    expect(awareness.getLocalState()?.cursor).toBeNull();

    // 卸载后移动不再上报
    act(() => {
      pointerMove(el, 300, 200);
    });
    expect(awareness.getLocalState()?.cursor).toBeNull();
    expect(result.current).toEqual([]);

    el.remove();
  });
});
