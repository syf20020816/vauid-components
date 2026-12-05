//! useSettings hook 单测
//! 运行：npx vitest run components/settings/__tests__/useSettings.test.tsx
//! 覆盖：默认值兜底、update 写入与 localStorage 持久化（key: vauid-settings）、
//!       部分存储字段与 DEFAULT_SETTINGS 合并、shortcuts 嵌套逐 action 兜底、
//!       损坏 JSON 回退默认值、update 多次调用幂等。
//! 环境说明：jsdom（含 localStorage）+ @testing-library/react renderHook。

// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useSettings } from "../hooks/useSettings";
import { DEFAULT_SETTINGS, type SettingsState } from "../types";
import { DEFAULT_SHORTCUTS } from "../../layout/shortcut";

const STORAGE_KEY = "vauid-settings";

const readStorage = (): string | null => localStorage.getItem(STORAGE_KEY);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

beforeEach(() => {
  localStorage.clear();
});

describe("useSettings 初始化", () => {
  it("无存储时返回 DEFAULT_SETTINGS 全量默认值", () => {
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS);
  });

  it("已有存储：存储字段覆盖默认值，未存字段保留默认", () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ micVolume: 30, lang: "en-US" }),
    );
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings.micVolume).toBe(30);
    expect(result.current.settings.lang).toBe("en-US");
    expect(result.current.settings.speakerVolume).toBe(
      DEFAULT_SETTINGS.speakerVolume,
    );
  });

  it("shortcuts 嵌套深合并：老存储缺项逐 action 兜底", () => {
    // 存了 shortcuts 但缺少 focusPrev / toggleLayout 等 action
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        shortcuts: { pagePrev: ["PageUp"] },
      }),
    );
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings.shortcuts.pagePrev).toEqual(["PageUp"]);
    expect(result.current.settings.shortcuts.pageNext).toEqual(
      DEFAULT_SHORTCUTS.pageNext,
    );
    expect(result.current.settings.shortcuts.focusPrev).toEqual(
      DEFAULT_SHORTCUTS.focusPrev,
    );
    expect(result.current.settings.shortcuts.toggleLayout).toEqual(
      DEFAULT_SHORTCUTS.toggleLayout,
    );
  });

  it("损坏 JSON：静默回退 DEFAULT_SETTINGS", () => {
    localStorage.setItem(STORAGE_KEY, "{not-valid-json!!");
    const { result } = renderHook(() => useSettings());
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe("useSettings 更新与持久化", () => {
  it("update 更新 settings 并同步写入 localStorage", () => {
    const { result } = renderHook(() => useSettings());

    act(() => result.current.update("micVolume", 42));
    expect(result.current.settings.micVolume).toBe(42);
    // 其余字段保持
    expect(result.current.settings.notifyMeetingStart).toBe(true);

    const stored = JSON.parse(readStorage()!) as Partial<SettingsState>;
    expect(stored.micVolume).toBe(42);
    expect(stored.speakerVolume).toBe(DEFAULT_SETTINGS.speakerVolume);
  });

  it("update shortcuts：整体替换该 key 值", () => {
    const { result } = renderHook(() => useSettings());
    const nextShortcuts = {
      ...DEFAULT_SHORTCUTS,
      pagePrev: [] as string[], // 空数组 = 禁用该动作
    };
    act(() => result.current.update("shortcuts", nextShortcuts));
    expect(result.current.settings.shortcuts.pagePrev).toEqual([]);
    expect(
      (JSON.parse(readStorage()!) as SettingsState).shortcuts.pagePrev,
    ).toEqual([]);
  });

  it("连续 update 多个 key：累积生效且各自持久化", () => {
    const { result } = renderHook(() => useSettings());
    act(() => {
      result.current.update("mirror", true);
      result.current.update("pageSize", 4);
    });
    expect(result.current.settings.mirror).toBe(true);
    expect(result.current.settings.pageSize).toBe(4);
    const stored = JSON.parse(readStorage()!) as Partial<SettingsState>;
    expect(stored.mirror).toBe(true);
    expect(stored.pageSize).toBe(4);
  });
});
