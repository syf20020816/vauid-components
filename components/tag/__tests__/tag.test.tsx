//! Tag 组件渲染测试
//! 运行：npx vitest run components/tag/__tests__/tag.test.tsx
//! 覆盖：children 渲染、icon 左/右位置、round 默认与关闭、className / onClick 透传、
//!       ref 转发。（组件无关闭按钮形态，故无对应断言。）
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Tag } from "../index";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Tag 渲染", () => {
  it("children 渲染，默认 round=true", () => {
    render(<Tag>标签</Tag>);
    const el = screen.getByText("标签");
    expect(el.tagName).toBe("SPAN");
    expect(el.className).toContain("vauid-tag");
    expect(el.className).toContain("vauid-tag--round");
  });

  it("round=false 关闭圆角修饰类", () => {
    render(<Tag round={false}>标签</Tag>);
    expect(screen.getByText("标签").className).not.toContain(
      "vauid-tag--round",
    );
  });

  it("icon 默认居左", () => {
    render(<Tag icon={<span data-testid="icon" />}>标签</Tag>);
    const el = screen.getByText("标签");
    expect(el.firstChild).toBe(el.querySelector('[data-testid="icon"]'));
  });

  it("iconPosition=right：icon 渲染在 children 之后", () => {
    render(
      <Tag icon={<span data-testid="icon" />} iconPosition="right">
        标签
      </Tag>,
    );
    const el = screen.getByText("标签");
    expect(el.lastChild).toBe(el.querySelector('[data-testid="icon"]'));
  });

  it("className 附加与 onClick 透传", () => {
    const onClick = vi.fn();
    render(
      <Tag className="my-tag" onClick={onClick}>
        标签
      </Tag>,
    );
    const el = screen.getByText("标签");
    expect(el.className).toContain("my-tag");
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("ref 转发到 span 元素", () => {
    const ref = createRef<HTMLSpanElement>();
    render(<Tag ref={ref}>标签</Tag>);
    expect(ref.current?.tagName).toBe("SPAN");
  });
});
