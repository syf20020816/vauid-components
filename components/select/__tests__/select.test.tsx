//! Select 组件交互测试
//! 运行：npx vitest run components/select/__tests__/select.test.tsx
//! 覆盖：受控 value 显示 label（非原始 value）、placeholder / defaultValue、
//!       aria-expanded / aria-haspopup / aria-selected、点选项 onChange（仅切换）与
//!       option.onClick（每次点击）的触发差异、disabled 项阻断、suffix 尾部渲染、
//!       键盘导航（ArrowDown/ArrowUp 循环跳过 disabled、初始高亮当前选中项、
//!       Enter 选中、Escape 关闭归还焦点）。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           RcTrigger 弹层挂在 body 下的 #vauid-popup-root（portal），关闭后
//!           保留 DOM 以 rc-trigger-popup-hidden 类隐藏，断言统一走 popupOpen()；
//!           选中后触发器展示区与选项文本重名，选项查询统一限定 role=option。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Select } from "../index";
import type { SelectProps } from "../index";
import type { Option } from "../../trigger/types";

// jsdom 无 ResizeObserver：RcTrigger 弹层定位依赖 @rc-component/resize-observer，注入 no-op stub
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

/** 每个用例独立构建 options，回调用 vi.fn() 避免跨用例累积 */
const makeOptions = (): Option[] => [
  { value: "a", label: "选项A", onClick: vi.fn(), onSelect: vi.fn() },
  { value: "b", label: "选项B", onClick: vi.fn(), onSelect: vi.fn() },
  { value: "c", label: "选项C", disabled: true, onClick: vi.fn(), onSelect: vi.fn() },
  { value: "d", label: "选项D", onClick: vi.fn(), onSelect: vi.fn() },
];

const renderSelect = (props: Partial<SelectProps> = {}) => {
  const options = props.options ?? makeOptions();
  const utils = render(<Select options={options} {...props} />);
  const trigger = document.querySelector<HTMLElement>(".vauid-select");
  if (!trigger) throw new Error("Select 触发器未渲染");
  return { ...utils, options, trigger };
};

/** 打开下拉（click 触发） */
const openListbox = (trigger: HTMLElement) => {
  fireEvent.click(trigger);
  return screen.getByRole("listbox");
};

/**
 * 按文本在弹层内找选项元素：选中后触发器展示区（.vauid-select-value）
 * 可能存在同名文本，必须限定 role=option 才能唯一定位菜单项。
 */
const optionEl = (label: string): HTMLElement => {
  const el = screen
    .getAllByText(label)
    .find((n) => n.getAttribute("role") === "option");
  if (!el) throw new Error(`选项 ${label} 未渲染`);
  return el;
};

/** RcTrigger 关闭后弹层保留 DOM，以 rc-trigger-popup-hidden 类隐藏 */
const popupOpen = () => {
  const el = document.querySelector<HTMLElement>(".rc-trigger-popup");
  return !!el && !el.classList.contains("rc-trigger-popup-hidden");
};

/** 触发器展示区当前文本（受控时恒为 value 对应 label） */
const displayText = (trigger: HTMLElement) =>
  trigger.querySelector(".vauid-select-value")?.textContent;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.getElementById("vauid-popup-root")?.remove();
});

describe("Select 显示与 aria", () => {
  it("受控 value 显示对应 label（不是 value 原始值）", () => {
    const { trigger } = renderSelect({ value: "b", options: makeOptions() });
    expect(displayText(trigger)).toBe("选项B");
  });

  it("无选中值时显示 placeholder", () => {
    const { trigger } = renderSelect({ placeholder: "请选择" });
    expect(displayText(trigger)).toBe("请选择");
  });

  it("非受控 defaultValue 回显 label，选中后更新", () => {
    const { trigger } = renderSelect({ defaultValue: "d", options: makeOptions() });
    expect(displayText(trigger)).toBe("选项D");

    openListbox(trigger);
    fireEvent.click(optionEl("选项A"));
    expect(displayText(trigger)).toBe("选项A");
  });

  it("点击触发器开菜单：role=listbox、aria-expanded、aria-haspopup", () => {
    const { trigger } = renderSelect();
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    const listbox = openListbox(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(listbox.getAttribute("role")).toBe("listbox");
    expect(trigger.className).toContain("vauid-select--open");
    expect(screen.getAllByRole("option")).toHaveLength(4);
  });

  it("aria-selected 落在选中项上", () => {
    renderSelect({ value: "b", options: makeOptions() });
    openListbox(document.querySelector<HTMLElement>(".vauid-select")!);

    expect(optionEl("选项A").getAttribute("aria-selected")).toBe("false");
    expect(optionEl("选项B").getAttribute("aria-selected")).toBe("true");
    expect(optionEl("选项C").getAttribute("aria-selected")).toBe("false");
  });

  it("disabled：点击不开菜单、aria-disabled、tabIndex=-1", () => {
    const { trigger } = renderSelect({ disabled: true });
    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.getAttribute("tabindex")).toBe("-1");

    fireEvent.click(trigger);
    expect(popupOpen()).toBe(false);
  });

  it("danger 项携带 vauid-dropdown-item--danger 类", () => {
    renderSelect({
      options: [{ value: "x", label: "删除", danger: true }],
    });
    openListbox(document.querySelector<HTMLElement>(".vauid-select")!);
    expect(
      optionEl("删除").classList.contains("vauid-dropdown-item--danger"),
    ).toBe(true);
  });

  it("suffix 渲染为 vauid-dropdown-item-suffix 尾部元素", () => {
    renderSelect({
      options: [{ value: "a", label: "选项A", suffix: "✓" }],
    });
    openListbox(document.querySelector<HTMLElement>(".vauid-select")!);
    expect(
      document.querySelector<HTMLElement>(".vauid-dropdown-item-suffix")
        ?.textContent,
    ).toBe("✓");
  });
});

describe("Select 选中与回调语义", () => {
  it("非受控：点选项触发 onChange(value, option) 并关闭，显示更新为选中 label", () => {
    const onChange = vi.fn();
    const { trigger, options } = renderSelect({ onChange, options: makeOptions() });
    openListbox(trigger);

    fireEvent.click(optionEl("选项B"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("b", options[1]);
    expect(popupOpen()).toBe(false);
    expect(displayText(trigger)).toBe("选项B");
  });

  it("受控模式下点已选中项：onChange 不触发、option.onClick 每次都触发、显示不变", () => {
    const { trigger, options } = renderSelect({ value: "a", options: makeOptions() });
    openListbox(trigger);
    fireEvent.click(optionEl("选项A"));
    expect(options[0].onSelect).not.toHaveBeenCalled(); // 已选中不触发 onSelect
    expect(options[0].onClick).toHaveBeenCalledTimes(1);

    openListbox(trigger);
    fireEvent.click(optionEl("选项A"));
    expect(options[0].onClick).toHaveBeenCalledTimes(2); // onClick 每次点击都触发
    expect(options[0].onSelect).not.toHaveBeenCalled();
    expect(displayText(trigger)).toBe("选项A"); // 受控显示不被内部状态改写
  });

  it("非受控切换：onChange 与 option.onSelect 各触发一次（仅切换时）", () => {
    const { trigger, options } = renderSelect({ options: makeOptions() });
    openListbox(trigger);
    fireEvent.click(optionEl("选项B"));
    expect(options[1].onSelect).toHaveBeenCalledTimes(1);
    expect(options[1].onClick).toHaveBeenCalledTimes(1);

    openListbox(trigger);
    fireEvent.click(optionEl("选项D"));
    expect(options[3].onSelect).toHaveBeenCalledTimes(1);
  });

  it("disabled 项：点击不触发任何回调、菜单保持打开", () => {
    const { trigger, options } = renderSelect({ options: makeOptions() });
    openListbox(trigger);

    const itemC = optionEl("选项C");
    expect(itemC.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(itemC);
    expect(options[2].onClick).not.toHaveBeenCalled();
    expect(options[2].onSelect).not.toHaveBeenCalled();
    expect(popupOpen()).toBe(true);
  });
});

describe("Select 键盘导航", () => {
  it("ArrowDown 打开菜单并高亮首项（焦点移入选项）", () => {
    const { trigger } = renderSelect();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(popupOpen()).toBe(true);
    const first = optionEl("选项A");
    expect(first.classList.contains("vauid-dropdown-item--keyboard")).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("ArrowDown/ArrowUp 循环移动并跳过 disabled 项", () => {
    const { trigger } = renderSelect();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const a = optionEl("选项A");
    const b = optionEl("选项B");
    const d = optionEl("选项D");

    // A(0) → 跳过 disabled C → B(1)
    fireEvent.keyDown(a, { key: "ArrowDown" });
    expect(b.classList.contains("vauid-dropdown-item--keyboard")).toBe(true);
    // B → D(3)
    fireEvent.keyDown(b, { key: "ArrowDown" });
    expect(d.classList.contains("vauid-dropdown-item--keyboard")).toBe(true);
    // D 末尾再向下 → 循环回 A(0)
    fireEvent.keyDown(d, { key: "ArrowDown" });
    expect(a.classList.contains("vauid-dropdown-item--keyboard")).toBe(true);
    // A 再向上 → 循环到末尾 D(3)
    fireEvent.keyDown(a, { key: "ArrowUp" });
    expect(d.classList.contains("vauid-dropdown-item--keyboard")).toBe(true);
  });

  it("Enter 打开时初始高亮为当前选中项；键盘选中触发 onChange", () => {
    const onChange = vi.fn();
    const { trigger, options } = renderSelect({
      value: "b",
      onChange,
      options: makeOptions(),
    });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "Enter" }); // 打开，初始高亮 B(1)
    expect(
      optionEl("选项B").classList.contains("vauid-dropdown-item--keyboard"),
    ).toBe(true);
    fireEvent.keyDown(optionEl("选项B"), { key: "ArrowDown" }); // 跳过 C → D(3)
    fireEvent.keyDown(optionEl("选项D"), { key: "Enter" }); // 选中 D

    expect(onChange).toHaveBeenCalledWith("d", options[3]);
    expect(options[3].onSelect).toHaveBeenCalledTimes(1);
    expect(popupOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("ArrowUp 打开菜单时高亮最后一个可导航项", () => {
    const { trigger } = renderSelect();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(
      optionEl("选项D").classList.contains("vauid-dropdown-item--keyboard"),
    ).toBe(true);
  });

  it("Escape 关闭菜单并把焦点还给触发器", () => {
    const { trigger } = renderSelect();
    trigger.focus();
    openListbox(trigger);

    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(popupOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("当前选中项 disabled 时，Enter 打开回退高亮第一个可导航项", () => {
    renderSelect({
      defaultValue: "c", // C 为 disabled
      options: makeOptions(),
    });
    const trigger = document.querySelector<HTMLElement>(".vauid-select")!;
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "Enter" });
    // C(2) disabled 不可导航 → 回退到第一个可导航项 A(0)
    expect(
      optionEl("选项A").classList.contains("vauid-dropdown-item--keyboard"),
    ).toBe(true);
  });
});

describe("Select ref 与卸载", () => {
  it("外部 ref 指向触发器 DOM 元素", () => {
    const ref = createRef<HTMLDivElement>();
    render(<Select ref={ref} options={makeOptions()} />);
    expect(ref.current).toBe(document.querySelector(".vauid-select"));
  });

  it("卸载不抛错", () => {
    const { unmount } = renderSelect();
    expect(() => unmount()).not.toThrow();
  });
});
