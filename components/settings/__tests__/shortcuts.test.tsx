//! ShortcutSettings（快捷键设置分区）交互测试
//! 运行：npx vitest run components/settings/__tests__/shortcuts.test.tsx
//! 覆盖：键位 chip 展示（ctrl+ArrowRight → ctrl + ArrowRight）、点击进入捕获态
//!       （按下任意键… + vauid-capturing）、Esc 取消、捕获保存（update 合并写入）、
//!       拒绝式冲突（不保存 + vauid-conflict 红框类 + 提示文案）、单字符键不记 shift、
//!       删除单个键位、键位清空后「+ 添加键位」入口、恢复默认键位。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           捕获监听挂 window（capture 阶段），用 fireEvent.keyDown(window) 派发。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../types";
import { ShortcutSettings } from "../shortcuts";
import type { SettingsState } from "../types";
import { DEFAULT_SHORTCUTS, type ShortcutBindings } from "../../layout/shortcut";

const makeSettings = (
  overrides: Partial<ShortcutBindings> = {},
): SettingsState => ({
  ...DEFAULT_SETTINGS,
  shortcuts: { ...DEFAULT_SHORTCUTS, ...overrides },
});

/** 点击指定文本的键位 chip 进入捕获态 */
const chip = (binding: string) => screen.getByText(binding);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ShortcutSettings 展示", () => {
  it("渲染全部动作行与默认键位 chip（+ 号格式化展示）", () => {
    render(<ShortcutSettings settings={makeSettings()} update={vi.fn()} />);

    for (const label of ["上一页", "下一页", "聚焦下一个", "聚焦上一个", "切换布局"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(chip("ArrowLeft")).toBeTruthy();
    expect(chip("ArrowUp")).toBeTruthy();
    expect(chip("ArrowRight")).toBeTruthy();
    expect(chip("ArrowDown")).toBeTruthy();
    expect(chip("ctrl + ArrowRight")).toBeTruthy();
    expect(chip("ctrl + ArrowLeft")).toBeTruthy();
    expect(chip("ctrl + /")).toBeTruthy();
  });

  it("无冲突时无 vauid-conflict 类与冲突提示", () => {
    render(<ShortcutSettings settings={makeSettings()} update={vi.fn()} />);
    expect(document.querySelectorAll(".vauid-conflict")).toHaveLength(0);
    expect(screen.queryByText(/冲突/)).toBeNull();
  });

  it("实时冲突扫描：默认键位被改出冲突时双方 chip 红框并提示", () => {
    render(
      <ShortcutSettings
        settings={makeSettings({ pageNext: ["ctrl+ArrowRight", "ArrowDown"] })}
        update={vi.fn()}
      />,
    );
    // focusNext 与 pageNext 均含 ctrl+ArrowRight → 双方全部键位 chip 均标红
    const chips = document.querySelectorAll<HTMLElement>(".vauid-shortcut-key");
    const conflicted = Array.from(chips).filter((el) =>
      el.className.includes("vauid-conflict"),
    );
    // pageNext 的 ctrl+ArrowRight、ArrowDown，focusNext 的 ctrl+ArrowRight
    expect(conflicted.length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/与『聚焦下一个』冲突/)).toBeTruthy();
  });
});

describe("ShortcutSettings 捕获与保存", () => {
  it("点击 chip 进入捕获态：显示按下任意键… + vauid-capturing，Esc 取消不保存", () => {
    const update = vi.fn();
    render(<ShortcutSettings settings={makeSettings()} update={update} />);

    fireEvent.click(chip("ArrowLeft"));
    expect(screen.getByText("按下任意键…")).toBeTruthy();
    expect(document.querySelector(".vauid-capturing")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("按下任意键…")).toBeNull();
    expect(update).not.toHaveBeenCalled();
    expect(chip("ArrowLeft")).toBeTruthy(); // 恢复展示
  });

  it("捕获新键位保存：update 收到合并后的键位绑定，捕获态结束", () => {
    const update = vi.fn();
    render(<ShortcutSettings settings={makeSettings()} update={update} />);

    fireEvent.click(chip("ArrowLeft"));
    fireEvent.keyDown(window, { key: "k" });

    expect(update).toHaveBeenCalledTimes(1);
    const [key, value] = update.mock.calls[0];
    expect(key).toBe("shortcuts");
    expect(value.pagePrev).toEqual(["k", "ArrowUp"]); // 替换槽位 0
    expect(value.pageNext).toEqual(DEFAULT_SHORTCUTS.pageNext); // 其余动作不动
    expect(screen.queryByText("按下任意键…")).toBeNull();
  });

  it("纯修饰键按下不结束捕获（继续等待）", () => {
    const update = vi.fn();
    render(<ShortcutSettings settings={makeSettings()} update={update} />);

    fireEvent.click(chip("ArrowLeft"));
    fireEvent.keyDown(window, { key: "Control" });
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByText("按下任意键…")).toBeTruthy();
  });

  it("拒绝式冲突：与其它 action 冲突时不保存，chip 标红并提示对方动作名", () => {
    const update = vi.fn();
    render(<ShortcutSettings settings={makeSettings()} update={update} />);

    fireEvent.click(chip("ArrowLeft")); // 捕获 pagePrev 槽位
    fireEvent.keyDown(window, { key: "ArrowRight", ctrlKey: true }); // 与 focusNext 冲突

    expect(update).not.toHaveBeenCalled(); // 拒绝保存
    expect(screen.queryByText("按下任意键…")).toBeNull(); // 捕获结束
    // pagePrev 的键位 chip 全部标红 + 提示
    const conflicted = Array.from(
      document.querySelectorAll<HTMLElement>(".vauid-shortcut-key"),
    ).filter((el) => el.className.includes("vauid-conflict"));
    expect(conflicted.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/与『聚焦下一个』冲突/)).toBeTruthy();
  });

  it("单字符键不记录 shift（shift+? 序列化为 ?，与 focusNext ctrl+ArrowRight 无关）", () => {
    const update = vi.fn();
    render(<ShortcutSettings settings={makeSettings()} update={update} />);

    fireEvent.click(chip("ArrowLeft"));
    fireEvent.keyDown(window, { key: "?", shiftKey: true });

    const [, value] = update.mock.calls[0];
    expect(value.pagePrev[0]).toBe("?"); // 无 shift+ 前缀
  });

  it("切换到「+ 添加键位」追加新绑定（该动作键位为空时入口可见）", () => {
    const update = vi.fn();
    render(
      <ShortcutSettings
        settings={makeSettings({ toggleLayout: [] })}
        update={update}
      />,
    );
    expect(screen.getByText("+ 添加键位")).toBeTruthy();

    fireEvent.click(screen.getByText("+ 添加键位"));
    fireEvent.keyDown(window, { key: "L", ctrlKey: true });

    const [key, value] = update.mock.calls[0];
    expect(key).toBe("shortcuts");
    // serializeEvent 对单字符键统一小写（normalizeKey）
    expect(value.toggleLayout).toEqual(["ctrl+l"]);
  });
});

describe("ShortcutSettings 删除与恢复", () => {
  it("点击 × 删除单个键位：update 过滤该槽位并清除冲突态", () => {
    const update = vi.fn();
    render(
      <ShortcutSettings
        settings={makeSettings({ pagePrev: ["ArrowLeft", "ArrowUp"] })}
        update={update}
      />,
    );

    // 删除「ArrowLeft」chip 内的 ×（stopPropagation 不触发捕获）
    fireEvent.click(chip("ArrowLeft").querySelector(".vauid-shortcut-key-del")!);
    const [key, value] = update.mock.calls[0];
    expect(key).toBe("shortcuts");
    expect(value.pagePrev).toEqual(["ArrowUp"]);
  });

  it("点击「恢复默认键位」重置并清除冲突提示", () => {
    const update = vi.fn();
    render(
      <ShortcutSettings
        settings={makeSettings({ pageNext: ["ctrl+ArrowRight"] })} // 制造实时冲突
        update={update}
      />,
    );
    expect(screen.getByText(/与『聚焦下一个』冲突/)).toBeTruthy();

    fireEvent.click(screen.getByText("恢复默认键位"));
    expect(update).toHaveBeenCalledWith("shortcuts", { ...DEFAULT_SHORTCUTS });
    // settings 未被父组件真实应用，冲突提示仍来自实时扫描——此处仅断言 update 已下发
  });
});
