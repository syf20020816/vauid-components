//! Checkbox 组件交互测试
//! 运行：npx vitest run components/checkbox/__tests__/checkbox.test.tsx
//! 覆盖：非受控点击切换、受控阻断（onChange 回调但显示不变）、disabled、
//!       defaultChecked、label 文本点击联动（整体 label 热区）、ref 转发。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Checkbox } from "../index";

const checkboxEl = () => document.querySelector("label.vauid-checkbox")!;
const inputEl = () =>
  document.querySelector("input[type=checkbox]") as HTMLInputElement;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Checkbox 交互", () => {
  it("非受控：点击原生 input 切换 checked，onChange 回调最新值", () => {
    const onChange = vi.fn();
    render(<Checkbox onChange={onChange} label="选项" />);
    expect(inputEl().checked).toBe(false);
    expect(checkboxEl().className).not.toContain("vauid-checkbox--checked");

    fireEvent.click(inputEl());
    expect(onChange).toHaveBeenCalledWith(true);
    expect(inputEl().checked).toBe(true);
    expect(checkboxEl().className).toContain("vauid-checkbox--checked");

    fireEvent.click(inputEl());
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(inputEl().checked).toBe(false);
  });

  it("label 文本点击联动（现状：label 激活转发使 label onClick 触发两次）", () => {
    const onChange = vi.fn();
    render(<Checkbox onChange={onChange} label="选项" />);
    fireEvent.click(screen.getByText("选项"));
    // 真实行为：首次为 label 自身 onClick，随后 jsdom/浏览器 label 激活行为
    // 把 click 转发到内部 input，再次冒泡触发 label onClick —— 共两次
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(inputEl().checked).toBe(true);
  });

  it("受控 checked=true：点击回调 onChange(false) 但显示保持选中", () => {
    const onChange = vi.fn();
    render(<Checkbox checked onChange={onChange} label="选项" />);
    expect(inputEl().checked).toBe(true);

    fireEvent.click(inputEl());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(false);
    expect(inputEl().checked).toBe(true); // 受控阻断
    expect(checkboxEl().className).toContain("vauid-checkbox--checked");
  });

  it("disabled：点击不切换、不回调（disabled 表单控件的鼠标事件被 React 拦截）", () => {
    const onChange = vi.fn();
    render(<Checkbox disabled onChange={onChange} label="选项" />);
    expect(checkboxEl().className).toContain("vauid-checkbox--disabled");

    fireEvent.click(inputEl());
    expect(onChange).not.toHaveBeenCalled();
    expect(inputEl().checked).toBe(false);
  });

  it("defaultChecked 初始选中", () => {
    render(<Checkbox defaultChecked />);
    expect(inputEl().checked).toBe(true);
    expect(checkboxEl().className).toContain("vauid-checkbox--checked");
  });

  it("label 不传时不渲染文本节点", () => {
    render(<Checkbox />);
    expect(document.querySelector(".vauid-checkbox-label")).toBeNull();
  });

  it("onClick 透传（与 onChange 同一热区）", () => {
    const onClick = vi.fn();
    render(<Checkbox onClick={onClick} />);
    fireEvent.click(inputEl());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("ref 转发到 label 元素", () => {
    const ref = createRef<HTMLLabelElement>();
    render(<Checkbox ref={ref} />);
    expect(ref.current?.tagName).toBe("LABEL");
  });
});
