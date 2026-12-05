//! std 房间上下文单测：RoomCtxProvider / useRoomCtx / useRoomCtxLayout
//! 运行：npx vitest run components/std/__tests__/ctx.test.tsx
//! 覆盖：Provider 外返回 null 并告警、Provider 内返回引擎实例、Provider 卸载销毁引擎、
//!       extra 的最新值 getter 语义、useRoomCtxLayout 视口回退判定（含 resize 响应）
//! jsdom 环境（document.documentElement 兜底容器 + window resize 事件）

// @vitest-environment jsdom
import { render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoomCtxProvider } from "../ctx";
import { useRoomCtx, useRoomCtxLayout } from "../ctx/hooks";
import { Engine } from "../../layout/engine";

/** jsdom 无 ResizeObserver：注入 no-op stub，满足引擎 init 后 watch() 的观察器构造 */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("std / useRoomCtx", () => {
  it("Provider 外使用返回 null，并输出使用警告", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useRoomCtx());
    expect(result.current).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      "[vauid] useRoomCtx 必须在 <RoomCtxProvider> 内使用",
    );
  });

  it("Provider 内使用返回包含布局引擎的上下文（引擎完成兜底初始化）", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result } = renderHook(() => useRoomCtx(), {
      wrapper: RoomCtxProvider,
    });
    expect(result.current).not.toBeNull();
    expect(result.current?.layout).toBeInstanceOf(Engine);
    // Provider 的 useLayoutEffect 会以 document.documentElement 兜底初始化引擎
    await waitFor(() => expect(result.current?.layout.isInitialized).toBe(true));
  });

  it("Provider 卸载时销毁引擎", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useRoomCtx(), {
      wrapper: RoomCtxProvider,
    });
    await waitFor(() => expect(result.current?.layout.isInitialized).toBe(true));
    const engine = result.current!.layout;
    unmount();
    expect(engine.isInitialized).toBe(false);
  });

  it("extra 经 getter 读取最新值（rerender 更新后可读）", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // 挂载探针：记录 useRoomCtx 读到的 extra
    let seenExtra: Record<string, unknown> | undefined;
    const Probe = () => {
      seenExtra = useRoomCtx()?.extra;
      return null;
    };

    const { rerender } = render(
      <RoomCtxProvider extra={{ roomId: "r1" }}>
        <Probe />
      </RoomCtxProvider>,
    );
    expect(seenExtra).toEqual({ roomId: "r1" });

    // context value 引用稳定；extra 经 effect 同步进 ref，下一次渲染经 getter 透出新值
    rerender(
      <RoomCtxProvider extra={{ roomId: "r2" }}>
        <Probe />
      </RoomCtxProvider>,
    );
    rerender(
      <RoomCtxProvider extra={{ roomId: "r2" }}>
        <Probe />
      </RoomCtxProvider>,
    );
    expect(seenExtra).toEqual({ roomId: "r2" });
  });
});

describe("std / useRoomCtxLayout", () => {
  const setViewportWidth = (width: number) => {
    Object.defineProperty(window, "innerWidth", {
      value: width,
      configurable: true,
      writable: true,
    });
  };

  it("无 Provider（无引擎）时 deviceType 为 undefined 且不报错", () => {
    const { result } = renderHook(() => useRoomCtxLayout().deviceType);
    expect(result.current).toBeUndefined();
  });

  it("引擎未绑定容器时按视口宽度回退判定（默认断点 768）", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setViewportWidth(1024);
    const { result } = renderHook(() => useRoomCtxLayout().deviceType, {
      wrapper: RoomCtxProvider,
    });
    expect(result.current).toBe("desktop");
  });

  it("视口宽度变化经 window resize 事件驱动重渲染（desktop ↔ mobile）", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setViewportWidth(1024);
    const { result } = renderHook(() => useRoomCtxLayout().deviceType, {
      wrapper: RoomCtxProvider,
    });
    expect(result.current).toBe("desktop");

    // 收窄到断点以下并触发 resize → 重渲染为 mobile
    setViewportWidth(500);
    await waitFor(() => {
      window.dispatchEvent(new Event("resize"));
      expect(result.current).toBe("mobile");
    });

    // 恢复桌面宽度
    setViewportWidth(1200);
    await waitFor(() => {
      window.dispatchEvent(new Event("resize"));
      expect(result.current).toBe("desktop");
    });
  });
});
