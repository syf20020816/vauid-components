//! std 地基 hooks 单测：useCls / mergeClassNames
//! 运行：npx vitest run components/std/__tests__/cls.test.tsx
//! 覆盖：单名 / 数组名 / 条件 false 过滤 / className 附加 / vcls 派生（- 与 __ 两种分隔）
//! 依赖 DOM 的 renderHook，jsdom 环境

// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCls } from "../hooks/cls";
import { mergeClassNames } from "../util";

describe("std / useCls", () => {
  it("单名：cls = vauid- 前缀 + 组件名", () => {
    const { result } = renderHook(() => useCls("toggle-trigger"));
    expect(result.current.cls).toBe("vauid-toggle-trigger");
  });

  it("className 附加到 cls 尾部", () => {
    const { result } = renderHook(() => useCls("toggle-trigger", "custom extra"));
    expect(result.current.cls).toBe("vauid-toggle-trigger custom extra");
  });

  it("数组名：各元素加 vauid- 前缀后拼接", () => {
    const { result } = renderHook(() =>
      useCls(["component-name", "active"]),
    );
    expect(result.current.cls).toBe("vauid-component-name vauid-active");
  });

  it("数组名：false / null / undefined 条件项被过滤", () => {
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) =>
        useCls(["component-name", active && "active"] as (string | false | null | undefined)[]),
      { initialProps: { active: true } },
    );
    expect(result.current.cls).toBe("vauid-component-name vauid-active");

    rerender({ active: false });
    expect(result.current.cls).toBe("vauid-component-name");
  });

  it("数组名 + className：附加项拼在末尾", () => {
    const { result } = renderHook(() =>
      useCls(["a", "b"], "extra"),
    );
    expect(result.current.cls).toBe("vauid-a vauid-b extra");
  });

  it("vcls：默认 - 分隔派生子元素类名", () => {
    const { result } = renderHook(() => useCls("toggle-trigger"));
    expect(result.current.vcls("button")).toBe("vauid-toggle-trigger-button");
    expect(result.current.vcls("icon")).toBe("vauid-toggle-trigger-icon");
  });

  it("vcls：isDown=true 用 __ 分隔（语义更重的子元素）", () => {
    const { result } = renderHook(() => useCls("toggle-trigger"));
    expect(result.current.vcls("dropdown", true)).toBe(
      "vauid-toggle-trigger__dropdown",
    );
  });

  it("数组名时 vcls 以首元素为预览名派生", () => {
    const { result } = renderHook(() =>
      useCls(["tile-float", "tile-float--leftTop"]),
    );
    expect(result.current.vcls("trigger")).toBe("vauid-tile-float-trigger");
  });
});

describe("std / mergeClassNames", () => {
  it("柯里化两段式拼接：bases 生成后再接收 other", () => {
    const base = mergeClassNames("dropdown-item");
    expect(base()).toBe("vauid-dropdown-item");
    expect(base("vauid-active")).toBe("vauid-dropdown-item vauid-active");
  });

  it("数组形式过滤 falsy 项，全 falsy 时仅剩空串", () => {
    const base = mergeClassNames(["a", false, null, undefined]);
    expect(base()).toBe("vauid-a");
    const empty = mergeClassNames([false, null, undefined]);
    expect(empty("tail")).toBe(" tail");
  });
});
