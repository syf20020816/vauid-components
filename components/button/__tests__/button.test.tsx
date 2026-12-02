//! Button 组件渲染与交互测试
//! 运行：npx vitest run components/button/__tests__/button.test.tsx
//! 覆盖：onClick 触发、disabled 阻断与修饰类、icon-only / icon+children 两种类名形态、
//!       iconPosition、round、size 三档、ref 转发、rest props 透传。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Button } from "../index";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Button 交互", () => {
  it("点击触发 onClick", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>按钮</Button>);
    fireEvent.click(screen.getByText("按钮"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("disabled：原生 button 失效，onClick 不触发、disabled 属性与修饰类同步", () => {
    const onClick = vi.fn();
    const { container } = render(
      <Button disabled onClick={onClick}>
        按钮
      </Button>,
    );
    const btn = container.querySelector("button")!;
    expect(btn.disabled).toBe(true);
    expect(btn.className).toContain("vauid-button--disabled");
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("rest props 透传（type / data-* / aria-*）", () => {
    const { container } = render(
      <Button type="submit" data-foo="bar" aria-label="提交">
        按钮
      </Button>,
    );
    const btn = container.querySelector("button")!;
    expect(btn.getAttribute("type")).toBe("submit");
    expect(btn.getAttribute("data-foo")).toBe("bar");
    expect(btn.getAttribute("aria-label")).toBe("提交");
  });

  it("ref 转发到原生 button 元素", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>按钮</Button>);
    expect(ref.current?.tagName).toBe("BUTTON");
    expect(ref.current?.textContent).toBe("按钮");
  });
});

describe("Button 形态", () => {
  it("icon + children：基础 button 类，icon 默认居左", () => {
    const { container } = render(
      <Button icon={<span data-testid="icon" />}>按钮</Button>,
    );
    const btn = container.querySelector("button")!;
    expect(btn.className).toContain("vauid-button");
    expect(btn.className).not.toContain("vauid-button--icon");
    // icon 在 children 之前
    const icon = btn.querySelector('[data-testid="icon"]')!;
    expect(btn.firstChild).toBe(icon);
  });

  it("icon-only（无 children）：--icon 形态类；无文本时按钮无可访问名称（现状记录）", () => {
    const { container } = render(<Button icon={<span data-testid="icon" />} />);
    const btn = container.querySelector("button")!;
    expect(btn.className).toContain("vauid-button--icon");
    expect(btn.textContent).toBe("");
    // 现状：icon-only 未自动补 aria-label，可访问性依赖使用方传入（不强改组件）
    expect(btn.getAttribute("aria-label")).toBeNull();
  });

  it("iconPosition=right：icon 渲染在 children 之后", () => {
    const { container } = render(
      <Button icon={<span data-testid="icon" />} iconPosition="right">
        按钮
      </Button>,
    );
    const btn = container.querySelector("button")!;
    expect(btn.lastChild).toBe(btn.querySelector('[data-testid="icon"]'));
  });

  it("size 三档与 round 修饰类", () => {
    for (const size of ["small", "medium", "large"] as const) {
      const { container, unmount } = render(<Button size={size}>按钮</Button>);
      expect(container.querySelector("button")!.className).toContain(
        `vauid-button--${size}`,
      );
      unmount();
    }

    const { container } = render(<Button round>按钮</Button>);
    expect(container.querySelector("button")!.className).toContain(
      "vauid-button--round",
    );
  });

  it("className 附加到修饰类之后", () => {
    const { container } = render(<Button className="my-btn">按钮</Button>);
    expect(container.querySelector("button")!.className).toContain("my-btn");
  });
});
