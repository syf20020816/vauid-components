//! Trigger 组件交互测试
//! 运行：npx vitest run components/trigger/__tests__/trigger.test.tsx
//! 覆盖：prefix/options/showLabel/ellipsis/maxLength/direction 各形态渲染、
//!       pressed → aria-pressed、aria-haspopup / aria-expanded 状态、
//!       点选项 onChange（仅切换）/ option.onClick（每次）/ onSelect（仅切换）、
//!       disabled / danger 项、键盘导航（ArrowDown/ArrowUp 循环跳过 disabled、
//!       Enter 选中、Escape 归还焦点）。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）；
//!           RcTrigger 弹层挂 body 下 #vauid-popup-root，关闭后以
//!           rc-trigger-popup-hidden 类隐藏，断言统一走 popupOpen()。
//! 开合说明：内层 Button onClick 会 stopPropagation（阻断业务层误响应），
//!           菜单开合由组件内部手动切换（按钮点击 toggle / icon 区与键盘走
//!           RcTrigger action），两条路径均可开合。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Trigger } from "../index";
import type { TriggerProps } from "../index";
import type { Option } from "../types";

// jsdom 无 ResizeObserver：RcTrigger 弹层定位依赖 @rc-component/resize-observer，注入 no-op stub
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

const makeOptions = (): Option[] => [
  { value: "a", label: "选项A", onClick: vi.fn(), onSelect: vi.fn() },
  { value: "b", label: "选项B", onClick: vi.fn(), onSelect: vi.fn() },
  { value: "c", label: "选项C", disabled: true, onClick: vi.fn(), onSelect: vi.fn() },
  { value: "d", label: "选项D", onClick: vi.fn(), onSelect: vi.fn() },
];

const renderTrigger = (props: Partial<TriggerProps> = {}) => {
  const options = props.options ?? makeOptions();
  const utils = render(<Trigger options={options} {...props} />);
  const root = document.querySelector<HTMLElement>(".vauid-toggle-trigger");
  const button = root?.querySelector<HTMLElement>("button");
  const icon = root?.querySelector<HTMLElement>(".vauid-toggle-trigger-icon");
  if (!root || !button || !icon) throw new Error("Trigger 结构未渲染完整");
  return { ...utils, options, root, button, icon };
};

/** 经 icon 区点击打开菜单（icon 区冒泡到 RcTrigger 触发；按钮路径见按钮开合用例） */
const openMenu = (icon: HTMLElement) => {
  fireEvent.click(icon);
  return screen.getByRole("menu");
};

/** RcTrigger 关闭后弹层保留 DOM，以 rc-trigger-popup-hidden 类隐藏 */
const popupOpen = () => {
  const el = document.querySelector<HTMLElement>(".rc-trigger-popup");
  return !!el && !el.classList.contains("rc-trigger-popup-hidden");
};

/** 弹层内按文本找下拉项（限定 role=menuitem，避免与按钮 label 重名） */
const itemEl = (label: string): HTMLElement => {
  const el = screen
    .getAllByText(label)
    .find((n) => n.getAttribute("role") === "menuitem");
  if (!el) throw new Error(`下拉项 ${label} 未渲染`);
  return el;
};

/** 按钮当前 label 文本 */
const buttonText = (button: HTMLElement) => button.textContent ?? "";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.getElementById("vauid-popup-root")?.remove();
});

describe("Trigger 渲染形态", () => {
  it("非受控默认选中首项：按钮显示首项 label，root 带 --horizontal 修饰类", () => {
    const { root, button } = renderTrigger();
    expect(root.className).toContain("vauid-toggle-trigger--horizontal");
    expect(buttonText(button)).toBe("选项A");
  });

  it("prefix 作为 icon 渲染进按钮内部", () => {
    const { button } = renderTrigger({
      prefix: <span data-testid="prefix-icon" />,
    });
    expect(button.querySelector('[data-testid="prefix-icon"]')).toBeTruthy();
  });

  it("showLabel=false 为 icon-only 形态：按钮不渲染文本", () => {
    const { button } = renderTrigger({ showLabel: false });
    expect(buttonText(button)).toBe("");
  });

  it("纯字符串 label 超 maxLength 截断加省略号；自定义 maxLength 生效", () => {
    const { button } = renderTrigger({
      options: [{ value: "long", label: "很长很长很长的标签" }],
    });
    // 默认 maxLength=6
    expect(buttonText(button)).toBe("很长很长很长...");

    const { unmount } = renderTrigger({
      options: [{ value: "long", label: "很长很长很长的标签" }],
      maxLength: 3,
      ellipsis: true,
    });
    expect(
      document.querySelectorAll(".vauid-toggle-trigger")[1]?.querySelector("button")
        ?.textContent,
    ).toBe("很长很...");
    unmount();
  });

  it("ellipsis=false 不截断", () => {
    const { button } = renderTrigger({
      options: [{ value: "long", label: "很长很长很长的标签" }],
      ellipsis: false,
    });
    expect(buttonText(button)).toBe("很长很长很长的标签");
  });

  it("options 为空时按钮兜底显示 placeholder 且无菜单内容", () => {
    const { icon, button } = renderTrigger({ options: [] });
    expect(buttonText(button)).toBe("Select");
    fireEvent.click(icon);
    // popup 为 null：弹层容器可能挂载但内部无任何菜单节点
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.querySelector('[role="menuitem"]')).toBeNull();
  });

  it("direction=vertical：root 带 --vertical 修饰类且 icon 不旋转", () => {
    const { root, icon } = renderTrigger({ direction: "vertical" });
    expect(root.className).toContain("vauid-toggle-trigger--vertical");
    const svg = icon.querySelector("svg");
    expect(svg?.getAttribute("style")).not.toContain("rotate");
  });

  it("styles 透传到各层；classNames 仅 trigger 被消费（button/icon/dropdown 未消费，见汇报）", () => {
    const { root, button, icon } = renderTrigger({
      styles: {
        trigger: { padding: "4px" },
        button: { margin: "1px" },
        icon: { color: "red" },
        dropdown: { color: "blue" },
      },
      classNames: { trigger: "t-x", button: "b-x", icon: "i-x", dropdown: "d-x" },
    });
    expect(root.className).toContain("t-x");
    expect(root.style.padding).toBe("4px");
    expect(button.style.margin).toBe("1px");
    expect(icon.style.color).toBe("red");

    openMenu(icon);
    const dropdown = document.querySelector<HTMLElement>(
      ".vauid-toggle-trigger-dropdown",
    )!;
    expect(dropdown.style.color).toBe("blue");
    // 现状：classNames.button / icon / dropdown 传入但组件未拼接（styles 正常透传）
    expect(button.className).not.toContain("b-x");
    expect(icon.className).not.toContain("i-x");
    expect(dropdown.className).not.toContain("d-x");
  });
});

describe("Trigger aria 与开合", () => {
  it("pressed 透传为按钮 aria-pressed；aria-haspopup=menu / aria-expanded 初始 false", () => {
    const { button } = renderTrigger({ pressed: true });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("未传 pressed 时 aria-pressed 不输出", () => {
    const { button } = renderTrigger();
    expect(button.getAttribute("aria-pressed")).toBeNull();
  });

  it("icon 区点击开菜单：aria-expanded 置 true，再点关闭", () => {
    const { icon, button } = renderTrigger();
    openMenu(icon);
    expect(button.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(icon);
    expect(popupOpen()).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("按钮点击开合菜单：aria-expanded 切换，再次点击关闭", () => {
    const { button } = renderTrigger();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(popupOpen()).toBe(true);

    fireEvent.click(button);
    expect(popupOpen()).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("用户 onClick 在按钮点击时触发（菜单开合同时发生）", () => {
    const onClick = vi.fn();
    const { button } = renderTrigger({ onClick });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("Trigger 选项点击语义", () => {
  it("点选项：onChange 触发一次并关闭；非受控下按钮 label 更新为新选项", () => {
    const onChange = vi.fn();
    const { icon, button, options } = renderTrigger({ onChange });
    openMenu(icon);

    fireEvent.click(itemEl("选项B"));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("b");
    expect(options[1].onSelect).toHaveBeenCalledTimes(1); // 仅切换时
    expect(options[1].onClick).toHaveBeenCalledTimes(1); // 每次点击
    expect(popupOpen()).toBe(false);
    expect(buttonText(button)).toBe("选项B");
  });

  it("受控 value：点选项 onChange 触发，但按钮 label 保持受控值", () => {
    const onChange = vi.fn();
    const { icon, button, options } = renderTrigger({
      value: "a",
      onChange,
    });
    openMenu(icon);
    fireEvent.click(itemEl("选项B"));

    expect(onChange).toHaveBeenCalledWith("b");
    expect(options[1].onSelect).toHaveBeenCalledTimes(1);
    expect(buttonText(button)).toBe("选项A"); // 受控显示不被内部状态改写
  });

  it("点已选中项：onChange / onSelect 不触发，option.onClick 每次都触发", () => {
    const onChange = vi.fn();
    const { icon, options } = renderTrigger({ onChange });
    openMenu(icon);
    fireEvent.click(itemEl("选项A"));
    expect(onChange).not.toHaveBeenCalled();
    expect(options[0].onSelect).not.toHaveBeenCalled();
    expect(options[0].onClick).toHaveBeenCalledTimes(1);
  });

  it("disabled 项：aria-disabled、点击不触发任何回调且菜单保持打开", () => {
    const onChange = vi.fn();
    const { icon, options } = renderTrigger({ onChange });
    openMenu(icon);

    const itemC = itemEl("选项C");
    expect(itemC.getAttribute("aria-disabled")).toBe("true");
    expect(itemC.className).toContain("vauid-disabled");
    fireEvent.click(itemC);
    expect(onChange).not.toHaveBeenCalled();
    expect(options[2].onClick).not.toHaveBeenCalled();
    expect(popupOpen()).toBe(true);
  });

  it("danger 项携带 vauid-danger 类", () => {
    const { icon } = renderTrigger({
      options: [{ value: "x", label: "退出", danger: true }],
    });
    openMenu(icon);
    expect(itemEl("退出").className).toContain("vauid-danger");
  });

  it("suffix 渲染为 vauid-dropdown-item-suffix 尾部元素", () => {
    const { icon } = renderTrigger({
      options: [{ value: "a", label: "选项A", suffix: "End" }],
    });
    openMenu(icon);
    expect(
      document.querySelector<HTMLElement>(".vauid-dropdown-item-suffix")
        ?.textContent,
    ).toBe("End");
  });
});

describe("Trigger 键盘导航", () => {
  it("ArrowDown 打开菜单并高亮当前选中项（首项）", () => {
    const { root } = renderTrigger();

    fireEvent.keyDown(root, { key: "ArrowDown" });
    expect(popupOpen()).toBe(true);
    const a = itemEl("选项A");
    expect(a.className).toContain("vauid-keyboard");
    expect(document.activeElement).toBe(a);
  });

  it("ArrowDown/ArrowUp 循环移动并跳过 disabled 项", () => {
    const { root } = renderTrigger();
    fireEvent.keyDown(root, { key: "ArrowDown" });
    const a = itemEl("选项A");
    const b = itemEl("选项B");
    const d = itemEl("选项D");

    // A(0) → 跳过 disabled C → B(1)
    fireEvent.keyDown(a, { key: "ArrowDown" });
    expect(b.className).toContain("vauid-keyboard");
    // B → D(3)
    fireEvent.keyDown(b, { key: "ArrowDown" });
    expect(d.className).toContain("vauid-keyboard");
    // D 末尾向下 → 循环回 A(0)
    fireEvent.keyDown(d, { key: "ArrowDown" });
    expect(a.className).toContain("vauid-keyboard");
    // A 向上 → 循环到 D(3)
    fireEvent.keyDown(a, { key: "ArrowUp" });
    expect(d.className).toContain("vauid-keyboard");
  });

  it("Enter 选中当前高亮项：onChange 触发且菜单关闭（焦点暂不归还按钮，见汇报）", () => {
    const onChange = vi.fn();
    const { root, options } = renderTrigger({ onChange });
    fireEvent.keyDown(root, { key: "ArrowDown" }); // 高亮 A(0)
    fireEvent.keyDown(itemEl("选项A"), { key: "ArrowDown" }); // 跳过 C → B(1)
    fireEvent.keyDown(itemEl("选项B"), { key: "Enter" });

    expect(onChange).toHaveBeenCalledWith("b");
    expect(options[1].onSelect).toHaveBeenCalledTimes(1);
    expect(popupOpen()).toBe(false);
    // 现状：Trigger 的键盘选中未调用 closeAndRefocus（Dropdown/Select 会归还焦点），
    // 焦点停留在已隐藏的菜单项上——不一致行为已记录，不改业务代码
    expect(document.activeElement).not.toBe(document.body);
  });

  it("Escape 关闭菜单并把焦点还给按钮", () => {
    const { root, button, icon } = renderTrigger();
    button.focus();
    openMenu(icon);

    fireEvent.keyDown(root, { key: "Escape" });
    expect(popupOpen()).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it("Button 上按 Enter/空格（冒泡到容器）打开菜单并选中", () => {
    const onChange = vi.fn();
    const { button, options } = renderTrigger({ onChange });
    button.focus();

    // 焦点在 Button，keydown 冒泡到容器统一处理
    fireEvent.keyDown(button, { key: "Enter" });
    expect(popupOpen()).toBe(true);
    fireEvent.keyDown(itemEl("选项A"), { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled(); // A 已是当前选中项，不触发
    expect(options[0].onClick).toHaveBeenCalledTimes(1);
  });
});
