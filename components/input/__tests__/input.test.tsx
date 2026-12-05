//! Input 组件族（Input / NumberInput / Password / TextArea）测试
//! 运行：npx vitest run components/input/__tests__/input.test.tsx
//! 覆盖：输入 onChange、受控 value、placeholder、suffix、disabled、bordered/block 类、
//!       ref 转发；NumberInput 的 min/max clamp 与 NaN 拦截、空串透传；
//!       Password 可见性切换；TextArea onChange 与 autoSize 高度调整、resize 类。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { Input, NumberInput, Password, TextArea } from "../index";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Input", () => {
  it("输入触发 onChange，target.value 为最新输入", () => {
    const onChange = vi.fn();
    render(<Input onChange={onChange} />);
    const input = document.querySelector("input")!;
    fireEvent.change(input, { target: { value: "hello" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.value).toBe("hello");
  });

  it("受控 value 回显", () => {
    render(<Input value="固定值" onChange={vi.fn()} />);
    expect((document.querySelector("input") as HTMLInputElement).value).toBe(
      "固定值",
    );
  });

  it("placeholder 渲染", () => {
    render(<Input placeholder="请输入" />);
    expect(
      (document.querySelector("input") as HTMLInputElement).placeholder,
    ).toBe("请输入");
  });

  it("suffix 渲染为 vauid-input-suffix 尾部元素", () => {
    render(<Input suffix={<span data-testid="suffix">单位</span>} />);
    const suffix = document.querySelector<HTMLElement>(".vauid-input-suffix");
    expect(suffix?.textContent).toBe("单位");
    expect(suffix?.querySelector('[data-testid="suffix"]')).toBeTruthy();
  });

  it("disabled：input 失效且 disabled 修饰类生效（React 仅拦截 disabled 的鼠标事件，change 仍派发）", () => {
    const onChange = vi.fn();
    render(<Input disabled onChange={onChange} />);
    const input = document.querySelector("input") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(document.querySelector(".vauid-input")!.className).toContain(
      "vauid-disabled",
    );
    // 现状：change 事件不受 React disabled 拦截（仅 click 等鼠标事件），仍会回调
    fireEvent.change(input, { target: { value: "x" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("bordered=false / block 类修饰", () => {
    render(<Input bordered={false} block />);
    const cls = document.querySelector("input")!.className;
    expect(cls).toContain("vauid-unbordered");
    expect(cls).toContain("vauid-block");
  });

  it("ref 转发到原生 input", () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input ref={ref} />);
    expect(ref.current?.tagName).toBe("INPUT");
  });
});

describe("NumberInput", () => {
  /** 在 onChange 回调内同步捕获 e.currentTarget.value（受控重渲染会重置 DOM 值） */
  const renderCapturing = (props: Partial<Parameters<typeof NumberInput>[0]> = {}) => {
    const captured: string[] = [];
    const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      captured.push(e.currentTarget.value);
    };
    render(<NumberInput {...props} onChange={onChange} />);
    const input = document.querySelector("input") as HTMLInputElement;
    return { captured, input };
  };

  it("数值输入透传 onChange（回调内读取到输入值）", () => {
    const { captured, input } = renderCapturing();
    fireEvent.change(input, { target: { value: "42" } });
    expect(captured).toEqual(["42"]);
  });

  it("min/max clamp：超出范围的输入在回调读取时已被修正", () => {
    const { captured, input } = renderCapturing({ min: 1, max: 10 });
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.change(input, { target: { value: "0" } });
    expect(captured).toEqual(["10", "1"]);
  });

  it("非数字输入（NaN）直接拦截，不触发 onChange", () => {
    const captured: string[] = [];
    const onChange = () => captured.push("x");
    render(<NumberInput onChange={onChange} />);
    fireEvent.change(document.querySelector("input")!, {
      target: { value: "abc" },
    });
    expect(captured).toEqual([]);
  });

  it("空串输入透传 onChange（受控有值时允许清空；React 对值未变化的事件不派发）", () => {
    const { captured, input } = renderCapturing({ value: 5 });
    fireEvent.change(input, { target: { value: "" } });
    expect(captured).toEqual([""]);
  });

  it("受控 value 未传时输入不回显（value ?? '' 恒为受控空串，现状记录）", () => {
    const { input } = renderCapturing();
    fireEvent.change(input, { target: { value: "42" } });
    // NumberInput 始终以 value ?? "" 受控，未传 value 时输入框展示恒为空串
    expect(input.value).toBe("");
  });

  it("type 渲染为 number", () => {
    render(<NumberInput />);
    expect(
      (document.querySelector("input") as HTMLInputElement).type,
    ).toBe("number");
  });
});

describe("Password", () => {
  it("默认 type=password；点击可见性按钮切换为 text 并回切", () => {
    render(<Password />);
    const input = document.querySelector("input") as HTMLInputElement;
    expect(input.type).toBe("password");

    const toggle = screen.getByLabelText("显示密码");
    fireEvent.click(toggle);
    expect(input.type).toBe("text");
    expect(screen.getByLabelText("隐藏密码")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("隐藏密码"));
    expect(input.type).toBe("password");
  });

  it("visibilityToggle=false 不渲染切换按钮", () => {
    render(<Password visibilityToggle={false} />);
    expect(screen.queryByLabelText("显示密码")).toBeNull();
  });
});

describe("TextArea", () => {
  it("输入触发 onChange", () => {
    const onChange = vi.fn();
    render(<TextArea onChange={onChange} />);
    fireEvent.change(document.querySelector("textarea")!, {
      target: { value: "多行" },
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("受控 value 回显与 rows 属性", () => {
    render(<TextArea value="内容" rows={3} onChange={vi.fn()} />);
    const el = document.querySelector("textarea") as HTMLTextAreaElement;
    expect(el.value).toBe("内容");
    expect(el.rows).toBe(3);
  });

  it("autoSize：挂载后按 minRows 设置最小高度（jsdom 行高回退 20）", () => {
    render(<TextArea autoSize minRows={2} />);
    const el = document.querySelector("textarea") as HTMLTextAreaElement;
    // jsdom scrollHeight=0、lineHeight 解析失败回退 20 → minHeight = 2*20 = 40
    expect(el.style.height).toBe("40px");
    expect(el.style.overflowY).toBe("hidden");
  });

  it("autoSize + maxRows：内容未超限时高度取 minRows 且不滚动（jsdom scrollHeight 恒 0）", () => {
    render(<TextArea autoSize maxRows={2} />);
    const el = document.querySelector("textarea") as HTMLTextAreaElement;
    // jsdom scrollHeight=0：height = max(0, minRows 1*20) = 20，未超 maxRows → 不滚动
    expect(el.style.height).toBe("20px");
    expect(el.style.overflowY).toBe("hidden");
  });

  it("resize=false 附加 no-resize 类", () => {
    render(<TextArea resize={false} />);
    expect(document.querySelector("textarea")!.className).toContain(
      "vauid-no-resize",
    );
  });

  it("disabled 修饰类", () => {
    render(<TextArea disabled />);
    const el = document.querySelector("textarea") as HTMLTextAreaElement;
    expect(el.disabled).toBe(true);
    expect(el.className).toContain("vauid-disabled");
  });
});
