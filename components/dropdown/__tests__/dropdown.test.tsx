//! Dropdown 组件交互测试
//! 运行：npx vitest run components/dropdown/__tests__/dropdown.test.tsx
//! 覆盖：点击/右键开合菜单与 aria 状态、菜单项点击/禁用/危险态、Escape 关闭、
//!       键盘导航（ArrowDown/ArrowUp 循环跳过 disabled、Enter 选中）、
//!       自定义 popup、direction 修饰类、ref 暴露 className。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           RcTrigger 弹层默认挂到 body 下的 #vauid-popup-root（portal），
//!           断言统一用 screen / document 查询，不依赖 container 子层级。

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Dropdown, type DropdownRef } from "../index";
import type { DropdownProps } from "../index";

// jsdom 无 ResizeObserver：RcTrigger 弹层定位依赖 @rc-component/resize-observer，注入 no-op stub
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

/** 每个用例独立构建 items，避免 vi.fn() 跨用例累积调用次数 */
const makeItems = (): NonNullable<DropdownProps["items"]> => [
  { value: "a", label: "菜单A", onClick: vi.fn() },
  { value: "b", label: "菜单B", disabled: true, onClick: vi.fn() },
  { value: "c", label: "菜单C", danger: true, onClick: vi.fn() },
  { value: "d", label: "菜单D", onClick: vi.fn() },
];

const renderDropdown = (props: Partial<DropdownProps> = {}) => {
  const items = makeItems();
  const utils = render(
    <Dropdown items={items} {...props}>
      <span>触发器</span>
    </Dropdown>,
  );
  // 触发器是包裹 children 的 div（RcTrigger child）
  const trigger = document.querySelector<HTMLElement>(".vauid-dropdown-trigger");
  if (!trigger) throw new Error("触发器未渲染");
  return { ...utils, items, trigger };
};

/** 打开菜单（默认 click 触发） */
const openMenu = (trigger: HTMLElement) => {
  fireEvent.click(trigger);
  return screen.getByRole("menu");
};

/**
 * RcTrigger 关闭后弹层并不从 DOM 移除，而是在 .rc-trigger-popup 容器上
 * 挂 rc-trigger-popup-hidden 类隐藏；「菜单是否打开」以该容器状态为准。
 */
const popupOpen = () => {
  const el = document.querySelector<HTMLElement>(".rc-trigger-popup");
  return !!el && !el.classList.contains("rc-trigger-popup-hidden");
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // RcTrigger 的弹层容器常驻 body，用例间清理避免相互干扰
  document.getElementById("vauid-popup-root")?.remove();
});

describe("Dropdown 开合与 aria", () => {
  it("默认关闭；点击触发器开菜单，aria-expanded / --open 修饰类同步", () => {
    const { trigger } = renderDropdown();

    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.classList.contains("vauid-dropdown-trigger--open")).toBe(
      false,
    );
    expect(popupOpen()).toBe(false);

    const menu = openMenu(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.classList.contains("vauid-dropdown-trigger--open")).toBe(
      true,
    );
    // 4 个选项全部渲染为 menuitem
    expect(screen.getAllByRole("menuitem")).toHaveLength(4);
    // 菜单默认纵向排列修饰类
    expect(menu.className).toContain("vauid-dropdown-menu--vertical");
  });

  it("再次点击触发器收起菜单", () => {
    const { trigger } = renderDropdown();
    openMenu(trigger);
    fireEvent.click(trigger);
    expect(popupOpen()).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("onOpenChange 在开/关时分别回调 true / false", () => {
    const onOpenChange = vi.fn();
    const { trigger } = renderDropdown({ onOpenChange });
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(onOpenChange).toHaveBeenNthCalledWith(1, true);
    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);
  });

  it("disabled：点击不开菜单、aria-disabled、onOpenChange 不回调", () => {
    const onOpenChange = vi.fn();
    const { trigger } = renderDropdown({ disabled: true, onOpenChange });

    expect(trigger.getAttribute("aria-disabled")).toBe("true");
    expect(trigger.classList.contains("vauid-dropdown-trigger--disabled")).toBe(
      true,
    );
    fireEvent.click(trigger);
    expect(popupOpen()).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("trigger=contextMenu：右键在鼠标位置弹出菜单（alignPoint）", () => {
    const { trigger } = renderDropdown({ trigger: "contextMenu" });

    fireEvent.contextMenu(trigger, { clientX: 20, clientY: 30 });
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  });

  it("自定义 popup 优先于 items 渲染", () => {
    renderDropdown({
      items: makeItems(),
      popup: <div data-testid="custom-popup">自定义内容</div>,
    });
    fireEvent.click(document.querySelector<HTMLElement>(".vauid-dropdown-trigger")!);
    expect(screen.getByTestId("custom-popup").textContent).toBe("自定义内容");
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("Dropdown 菜单项点击", () => {
  it("点击菜单项触发 onClick(value, event) 并关闭菜单", () => {
    const { items, trigger } = renderDropdown();
    openMenu(trigger);

    fireEvent.click(screen.getByText("菜单A"));
    expect(items[0].onClick).toHaveBeenCalledTimes(1);
    expect(items[0].onClick).toHaveBeenCalledWith(
      "a",
      expect.anything(),
    );
    expect(popupOpen()).toBe(false);
  });

  it("disabled 项：aria-disabled、点击不触发 onClick 且菜单保持打开", () => {
    const { items, trigger } = renderDropdown();
    openMenu(trigger);

    const itemB = screen.getByText("菜单B");
    expect(itemB.getAttribute("aria-disabled")).toBe("true");
    expect(
      itemB.classList.contains("vauid-dropdown-item--disabled"),
    ).toBe(true);

    fireEvent.click(itemB);
    expect(items[1].onClick).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("danger 项携带 vauid-dropdown-item--danger 类", () => {
    const { trigger } = renderDropdown();
    openMenu(trigger);
    expect(
      screen.getByText("菜单C").classList.contains("vauid-dropdown-item--danger"),
    ).toBe(true);
  });

  it("suffix 渲染为 vauid-dropdown-item-suffix 尾部元素", () => {
    renderDropdown({
      items: [{ value: "a", label: "菜单A", suffix: "⌘A" }],
    });
    openMenu(document.querySelector<HTMLElement>(".vauid-dropdown-trigger")!);
    const suffix = document.querySelector<HTMLElement>(
      ".vauid-dropdown-item-suffix",
    );
    expect(suffix?.textContent).toBe("⌘A");
  });
});

describe("Dropdown Escape 与键盘导航", () => {
  it("Escape 关闭菜单并把焦点还给触发器", () => {
    const { trigger } = renderDropdown();
    trigger.focus();
    openMenu(trigger);

    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(popupOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("ArrowDown 打开菜单并高亮首项（焦点移入菜单项）", () => {
    const { trigger } = renderDropdown();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(screen.getByRole("menu")).toBeTruthy();
    const first = screen.getByText("菜单A");
    // 键盘高亮态修饰类 + DOM 焦点落在当前高亮项
    expect(first.classList.contains("vauid-dropdown-item--keyboard")).toBe(
      true,
    );
    expect(document.activeElement).toBe(first);
  });

  it("ArrowDown/ArrowUp 循环移动并跳过 disabled 项", () => {
    const { trigger } = renderDropdown();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const itemA = screen.getByText("菜单A");
    const itemC = screen.getByText("菜单C");
    const itemD = screen.getByText("菜单D");

    // A(0) → 跳过 disabled B → C(2)
    fireEvent.keyDown(itemA, { key: "ArrowDown" });
    expect(itemC.classList.contains("vauid-dropdown-item--keyboard")).toBe(
      true,
    );
    // C → D(3)
    fireEvent.keyDown(itemC, { key: "ArrowDown" });
    expect(itemD.classList.contains("vauid-dropdown-item--keyboard")).toBe(
      true,
    );
    // D 末尾再向下 → 循环回 A(0)
    fireEvent.keyDown(itemD, { key: "ArrowDown" });
    expect(itemA.classList.contains("vauid-dropdown-item--keyboard")).toBe(
      true,
    );
    // A 再向上 → 循环到末尾 D(3)
    fireEvent.keyDown(itemA, { key: "ArrowUp" });
    expect(itemD.classList.contains("vauid-dropdown-item--keyboard")).toBe(
      true,
    );
  });

  it("ArrowUp 打开菜单时高亮最后一个可导航项", () => {
    const { trigger } = renderDropdown();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(screen.getByText("菜单D").classList.contains("vauid-dropdown-item--keyboard")).toBe(
      true,
    );
  });

  it("Enter 选中当前高亮项：onClick 触发、菜单关闭、焦点归还触发器", () => {
    const { items, trigger } = renderDropdown();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" }); // 高亮 A(0)
    fireEvent.keyDown(screen.getByText("菜单A"), { key: "ArrowDown" }); // 跳过 disabled B → C(2)
    fireEvent.keyDown(screen.getByText("菜单C"), { key: "ArrowDown" }); // C → D(3)
    fireEvent.keyDown(screen.getByText("菜单D"), { key: "Enter" });

    expect(items[3].onClick).toHaveBeenCalledWith("d", expect.anything());
    expect(popupOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("空格键与 Enter 同语义：打开菜单 / 选中高亮项", () => {
    const { items, trigger } = renderDropdown();
    trigger.focus();

    fireEvent.keyDown(trigger, { key: " " });
    expect(popupOpen()).toBe(true);
    fireEvent.keyDown(screen.getByText("菜单A"), { key: " " });
    expect(items[0].onClick).toHaveBeenCalled();
    expect(popupOpen()).toBe(false);
  });
});

describe("Dropdown ref 与形态", () => {
  it("ref 暴露已处理好的 trigger / popup / item className", () => {
    const ref = createRef<DropdownRef>();
    render(
      <Dropdown ref={ref} items={makeItems()} classNames={{ item: "x-item" }}>
        <span>触发器</span>
      </Dropdown>,
    );

    expect(ref.current?.triggerClassName).toBe("vauid-dropdown-trigger");
    expect(ref.current?.popupClassName).toBe(
      "vauid-dropdown-menu vauid-dropdown-menu--vertical",
    );
    expect(ref.current?.itemClassName).toBe("vauid-dropdown-item x-item");
  });

  it("direction=horizontal 时菜单带横向修饰类", () => {
    const { trigger } = renderDropdown({ direction: "horizontal" });
    const menu = openMenu(trigger);
    expect(menu.className).toContain("vauid-dropdown-menu--horizontal");
  });

  it("classNames / styles 透传到触发器与菜单", () => {
    const { trigger } = renderDropdown({
      classNames: { trigger: "my-trigger", dropdown: "my-dropdown" },
      styles: { trigger: { color: "red" }, dropdown: { color: "blue" } },
    });
    expect(trigger.className).toContain("my-trigger");
    const menu = openMenu(trigger);
    expect(menu.className).toContain("my-dropdown");
    expect(menu.style.color).toBe("blue");
  });

  it("卸载不抛错", () => {
    const { unmount } = renderDropdown();
    expect(() => act(() => unmount())).not.toThrow();
  });
});
