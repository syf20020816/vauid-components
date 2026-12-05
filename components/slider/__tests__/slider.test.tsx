//! Slider 组件交互测试
//! 运行：npx vitest run components/slider/__tests__/slider.test.tsx
//! 覆盖：role=slider 与 aria-valuemin/max/now/orientation/disabled、受控与非受控、
//!       键盘（ArrowRight/ArrowLeft/ArrowUp/ArrowDown/Home/End → onChange /
//!       onChangeComplete、边界 clamp）、step 半步（0.5）精度、
//!       pointer 按下/拖动/抬起（横向与纵向取值）、disabled 阻断、min==max 边界。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           jsdom 无 pointer capture 与布局：setPointerCapture /
//!           releasePointerCapture 注入 no-op stub；track 的
//!           getBoundingClientRect stub 为固定几何（宽 100 / 高 100）供
//!           pointer 取值计算。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Slider } from "../index";
import type { SliderProps } from "../index";

// jsdom 未实现 pointer capture：组件 pointerdown/up 内直接调用，注入 no-op stub
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};

const renderSlider = (props: Partial<SliderProps> = {}) => {
  const utils = render(<Slider {...props} />);
  const root = screen.getByRole("slider");
  const track = root.querySelector<HTMLElement>(".vauid-slider-track");
  if (!track) throw new Error("slider track 未渲染");
  return { ...utils, root, track };
};

/** 将 track 几何 stub 为固定矩形（横向宽 100 / 纵向高 100，原点 0,0） */
const stubTrackRect = (track: HTMLElement, vertical = false) => {
  vi.spyOn(track, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 100,
        bottom: 100,
        width: 100,
        height: 100,
        toJSON: () => ({}),
      }) as DOMRect,
  );
  void vertical;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Slider 渲染与 aria", () => {
  it("role=slider 与 aria-valuemin/max/now 与受控 value 一致", () => {
    const { root } = renderSlider({ value: 40, min: 10, max: 90 });
    expect(root.getAttribute("aria-valuemin")).toBe("10");
    expect(root.getAttribute("aria-valuemax")).toBe("90");
    expect(root.getAttribute("aria-valuenow")).toBe("40");
    expect(root.getAttribute("aria-orientation")).toBe("horizontal");
    expect(root.getAttribute("aria-disabled")).toBe("false");
    expect(root.getAttribute("tabindex")).toBe("0");
  });

  it("direction=vertical 输出 aria-orientation=vertical", () => {
    const { root } = renderSlider({ direction: "vertical" });
    expect(root.getAttribute("aria-orientation")).toBe("vertical");
  });

  it("非受控 defaultValue 决定 aria-valuenow；filled/thumb 宽度按百分比渲染", () => {
    const { root } = renderSlider({ defaultValue: 50 });
    expect(root.getAttribute("aria-valuenow")).toBe("50");
    const filled = root.querySelector<HTMLElement>(".vauid-slider-filled")!;
    const thumb = root.querySelector<HTMLElement>(".vauid-slider-thumb")!;
    expect(filled.style.width).toBe("50%");
    expect(thumb.style.left).toBe("50%");
  });

  it("disabled：aria-disabled、tabIndex=-1、disabled 修饰类", () => {
    const { root } = renderSlider({ disabled: true });
    expect(root.getAttribute("aria-disabled")).toBe("true");
    expect(root.getAttribute("tabindex")).toBe("-1");
    // 修饰类为数组项 "disabled"（裸 modifier），生成 vauid-disabled
    expect(root.className).toContain("vauid-disabled");
  });

  it("min==max：filled 宽度为 0%，aria-valuenow 为 min", () => {
    const { root } = renderSlider({ min: 5, max: 5, defaultValue: 5 });
    expect(root.getAttribute("aria-valuenow")).toBe("5");
    expect(
      root.querySelector<HTMLElement>(".vauid-slider-filled")!.style.width,
    ).toBe("0%");
  });
});

describe("Slider 键盘操作", () => {
  it("ArrowRight / ArrowUp 增 step 并触发 onChange + onChangeComplete", () => {
    const onChange = vi.fn();
    const onChangeComplete = vi.fn();
    const { root } = renderSlider({ defaultValue: 10, onChange, onChangeComplete });

    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(11);
    expect(root.getAttribute("aria-valuenow")).toBe("11");
    expect(onChangeComplete).toHaveBeenLastCalledWith(11);

    fireEvent.keyDown(root, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(12);
  });

  it("ArrowLeft / ArrowDown 减 step", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ defaultValue: 10, onChange });

    fireEvent.keyDown(root, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith(9);
    fireEvent.keyDown(root, { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith(8);
  });

  it("边界 clamp：Home 到 min、End 到 max、越界不再变化", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ defaultValue: 50, min: 0, max: 100, onChange });

    fireEvent.keyDown(root, { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith(0);
    expect(root.getAttribute("aria-valuenow")).toBe("0");

    // 已在 min：再减不触发
    fireEvent.keyDown(root, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(root, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith(100);
    expect(root.getAttribute("aria-valuenow")).toBe("100");

    // 已在 max：再加不触发
    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("step 半步（0.5）精度", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ defaultValue: 0, step: 0.5, onChange });

    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(0.5);
    expect(root.getAttribute("aria-valuenow")).toBe("0.5");
    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it("非方向键不触发任何回调", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ defaultValue: 10, onChange });
    fireEvent.keyDown(root, { key: "a" });
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-valuenow")).toBe("10");
  });

  it("disabled：键盘操作被阻断", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ defaultValue: 10, disabled: true, onChange });
    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-valuenow")).toBe("10");
  });

  it("受控模式：键盘触发 onChange 但 aria-valuenow 保持受控值", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ value: 40, onChange });
    fireEvent.keyDown(root, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith(41);
    expect(root.getAttribute("aria-valuenow")).toBe("40");
  });

  it("min==max：End/Home 无可移动空间，不触发 onChange", () => {
    const onChange = vi.fn();
    const { root } = renderSlider({ min: 5, max: 5, defaultValue: 5, onChange });
    fireEvent.keyDown(root, { key: "End" });
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-valuenow")).toBe("5");
  });
});

describe("Slider pointer 操作", () => {
  it("横向：pointerdown 在轨道 50% 处取值 50，拖动到 25% 取值 25，抬起触发 onChangeComplete", () => {
    const onChange = vi.fn();
    const onChangeComplete = vi.fn();
    const { root, track } = renderSlider({ defaultValue: 0, onChange, onChangeComplete });
    stubTrackRect(track);

    fireEvent.pointerDown(root, { clientX: 50, clientY: 0, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(50);

    fireEvent.pointerMove(root, { clientX: 25, clientY: 0, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(25);

    fireEvent.pointerUp(root, { clientX: 25, clientY: 0, pointerId: 1 });
    expect(onChangeComplete).toHaveBeenLastCalledWith(25);
    expect(root.getAttribute("aria-valuenow")).toBe("25");
  });

  it("取值按 step 对齐（step=25 时点击 30% 处得到 25）", () => {
    const onChange = vi.fn();
    const { root, track } = renderSlider({ defaultValue: 0, step: 25, onChange });
    stubTrackRect(track);

    fireEvent.pointerDown(root, { clientX: 30, clientY: 0, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(25);
    expect(root.getAttribute("aria-valuenow")).toBe("25");
  });

  it("纵向：底部为 min 顶部为 max（clientY 越小值越大）", () => {
    const onChange = vi.fn();
    const { root, track } = renderSlider({
      direction: "vertical",
      defaultValue: 0,
      onChange,
    });
    stubTrackRect(track);

    fireEvent.pointerDown(root, { clientX: 0, clientY: 25, pointerId: 1 });
    // pct = 1 - 25/100 = 0.75 → 75
    expect(onChange).toHaveBeenLastCalledWith(75);
    const filled = root.querySelector<HTMLElement>(".vauid-slider-filled")!;
    expect(filled.style.height).toBe("75%");
    expect(
      root.querySelector<HTMLElement>(".vauid-slider-thumb")!.style.bottom,
    ).toBe("75%");
  });

  it("pointer 取值 clamp 在 [min, max] 内", () => {
    const onChange = vi.fn();
    const { root, track } = renderSlider({ defaultValue: 50, min: 20, max: 80, onChange });
    stubTrackRect(track);

    fireEvent.pointerDown(root, { clientX: 200, clientY: 0, pointerId: 1 });
    expect(onChange).toHaveBeenLastCalledWith(80);
    expect(root.getAttribute("aria-valuenow")).toBe("80");
  });

  it("未按下时 pointermove 不更新；抬起后才可再次按下取值", () => {
    const onChange = vi.fn();
    const { root, track } = renderSlider({ defaultValue: 0, onChange });
    stubTrackRect(track);

    // 未按下：move 不取值
    fireEvent.pointerMove(root, { clientX: 50, clientY: 0, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();

    // 抬起后 move 也不再更新（draggingRef 已复位）
    fireEvent.pointerDown(root, { clientX: 50, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(root, { clientX: 50, clientY: 0, pointerId: 1 });
    const calls = onChange.mock.calls.length;
    fireEvent.pointerMove(root, { clientX: 80, clientY: 0, pointerId: 1 });
    expect(onChange.mock.calls.length).toBe(calls);
  });

  it("disabled：pointerdown 不取值", () => {
    const onChange = vi.fn();
    const { root, track } = renderSlider({ disabled: true, onChange });
    stubTrackRect(track);

    fireEvent.pointerDown(root, { clientX: 50, clientY: 0, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
    expect(root.getAttribute("aria-valuenow")).toBe("0");
  });
});
