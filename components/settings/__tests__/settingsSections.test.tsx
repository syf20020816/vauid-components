//! SettingsPanel / 各分区组件测试
//! 运行：npx vitest run components/settings/__tests__/settingsSections.test.tsx
//! 覆盖：SettingsPanel 分区 tab 切换与受控、NormalSettings（通知 checkbox /
//!       性能模式 Select / 语言行按 langOptions 显隐）、AudioSettings（mock
//!       DeviceTrigger/DeviceSlider，音量 slider、增强项 checkbox、tip 文案、
//!       mediaDevices 缺失时扬声器空列表兜底）、VideoSettings（镜像/自动开启/
//!       单页人数 tip）、SystemSettings（四类统计卡片数值格式化与缺项 "-"）、
//!       StatCard 基础渲染。
//! 环境说明：jsdom + @testing-library/react（断言用原生 expect）。
//!           controller/device 依赖 getUserMedia/JSB，统一 vi.mock 为空壳；
//!           settings/audio 自身的 navigator.mediaDevices 未实现路径由组件内
//!           try/catch 兜底为空列表，无需额外 mock。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { SliderProps } from "../../slider";
import { DEFAULT_SETTINGS, type SettingsState } from "../types";
import type { Option } from "../../trigger/types";

// jsdom 无 ResizeObserver：Select/RcTrigger 弹层定位依赖，注入 no-op stub
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

// DeviceTrigger / DeviceSlider 依赖 getUserMedia（JSB 链路），mock 为可断言的空壳
vi.mock("../../controller/device", () => ({
  DeviceTrigger: {
    Audio: () => <div data-testid="device-trigger-audio" />,
    Video: () => <div data-testid="device-trigger-video" />,
  },
  DeviceSlider: {
    Microphone: (props: SliderProps) => (
      <div data-testid="device-slider-mic" data-value={props.defaultValue} />
    ),
  },
}));

import { SettingsPanel } from "../index";
import { AudioSettings } from "../audio";
import { NormalSettings } from "../normal";
import { SystemSettings } from "../system";
import { VideoSettings } from "../video";
import { StatCard } from "../cards";
import { useSettings } from "../hooks/useSettings";

/** 带 update 真实接线的分区渲染辅助（设置经 useSettings 持久化） */
const SectionHarness = ({
  section,
  langOptions,
}: {
  section: "normal" | "audio" | "video";
  langOptions?: Option[];
}) => {
  const { settings, update } = useSettings();
  if (section === "normal") {
    return <NormalSettings settings={settings} update={update} langOptions={langOptions} />;
  }
  if (section === "audio") {
    return <AudioSettings settings={settings} update={update} />;
  }
  return <VideoSettings settings={settings} update={update} />;
};

/** RcTrigger 弹层开合辅助 */
const popupOpen = () => {
  const el = document.querySelector<HTMLElement>(".rc-trigger-popup");
  return !!el && !el.classList.contains("rc-trigger-popup-hidden");
};

/** 弹层内按文本找选项（限定 role=option） */
const optionEl = (label: string): HTMLElement => {
  const el = screen
    .getAllByText(label)
    .find((n) => n.getAttribute("role") === "option");
  if (!el) throw new Error(`选项 ${label} 未渲染`);
  return el;
};

const LANG_OPTIONS: Option[] = [
  { value: "zh-CN", label: "简体中文" },
  { value: "en-US", label: "English" },
];

const checkboxByLabel = (label: string) => {
  const box = screen.getByText(label).closest("label.vauid-checkbox");
  if (!box) throw new Error(`checkbox ${label} 未渲染`);
  return box as HTMLElement;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  document.getElementById("vauid-popup-root")?.remove();
});

describe("SettingsPanel 分区切换", () => {
  it("默认常规分区；点击 nav 切换并回调 onTabChange", () => {
    const onTabChange = vi.fn();
    render(<SettingsPanel onTabChange={onTabChange} langOptions={LANG_OPTIONS} />);

    expect(screen.getByText("常规")).toBeTruthy();
    expect(screen.getByText("会议开始通知")).toBeTruthy();

    fireEvent.click(screen.getByText("音频"));
    expect(screen.getByTestId("device-trigger-audio")).toBeTruthy();
    expect(onTabChange).toHaveBeenCalledWith("audio");

    fireEvent.click(screen.getByText("系统"));
    expect(screen.getByText("负载")).toBeTruthy();
  });

  it("重复点击当前分区不触发 onTabChange", () => {
    const onTabChange = vi.fn();
    render(<SettingsPanel onTabChange={onTabChange} />);
    fireEvent.click(screen.getByText("常规"));
    expect(onTabChange).not.toHaveBeenCalled();
  });

  it("受控 tab：外部传 tab 时内部切换失效", () => {
    render(<SettingsPanel tab="video" langOptions={LANG_OPTIONS} />);
    expect(screen.getByText("加入会议自动开启摄像头")).toBeTruthy();
    fireEvent.click(screen.getByText("音频"));
    // 受控：仍在视频分区
    expect(screen.getByText("加入会议自动开启摄像头")).toBeTruthy();
  });

  it("设置项修改经 useSettings 持久化到 localStorage", () => {
    render(<SettingsPanel defaultTab="video" />);
    fireEvent.click(checkboxByLabel("镜像我的画面"));
    const stored = JSON.parse(
      localStorage.getItem("vauid-settings")!,
    ) as Partial<SettingsState>;
    expect(stored.mirror).toBe(true);
  });
});

describe("NormalSettings 常规分区", () => {
  it("通知 checkbox 回显 settings；切换触发 update", () => {
    render(<SectionHarness section="normal" />);
    const notifyBox = checkboxByLabel("会议开始通知");
    expect(
      notifyBox.querySelector<HTMLInputElement>("input")!.checked,
    ).toBe(true);

    fireEvent.click(notifyBox);
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).notifyMeetingStart,
    ).toBe(false);
  });

  it("性能模式 Select 回显当前值；切换选项触发 update", () => {
    render(<SectionHarness section="normal" />);
    const trigger = document.querySelector<HTMLElement>(".vauid-select")!;
    expect(trigger.querySelector(".vauid-select-value")?.textContent).toBe(
      "标准",
    );

    fireEvent.click(trigger);
    fireEvent.click(optionEl("节能"));
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).performanceMode,
    ).toBe("powerSaving");
  });

  it("未传 langOptions 不渲染语言行；传入后渲染且可选", () => {
    const { unmount } = render(<SectionHarness section="normal" />);
    expect(screen.queryByText("语言")).toBeNull();
    unmount();

    render(<SectionHarness section="normal" langOptions={LANG_OPTIONS} />);
    expect(screen.getByText("语言")).toBeTruthy();
    // 页面有两个 Select（性能模式 / 语言）：定位显示「简体中文」的语言选择器
    const langTrigger = Array.from(
      document.querySelectorAll<HTMLElement>(".vauid-select"),
    ).find((el) => el.textContent === "简体中文")!;
    fireEvent.click(langTrigger);
    fireEvent.click(optionEl("English"));
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).lang,
    ).toBe("en-US");
  });
});

describe("AudioSettings 音频分区", () => {
  it("各设置行渲染：Device 组件 mock 挂载、音量 slider aria 正确", () => {
    render(<SectionHarness section="audio" />);

    expect(screen.getByTestId("device-trigger-audio")).toBeTruthy();
    expect(screen.getByTestId("device-slider-mic").getAttribute("data-value")).toBe(
      String(DEFAULT_SETTINGS.micVolume),
    );
    // 输出音量 slider：受控 value=speakerVolume(100)
    const sliders = screen.getAllByRole("slider");
    const speakerSlider = sliders.find(
      (el) => el.getAttribute("aria-valuenow") === "100",
    );
    expect(speakerSlider?.getAttribute("aria-valuemax")).toBe("100");
  });

  it("mediaDevices 未实现时扬声器列表兜底为空，placeholder 正常", () => {
    render(<SectionHarness section="audio" />);
    const selects = document.querySelectorAll(".vauid-select");
    // 扬声器行是第二个 Select（第一个为常规分区没有；audio 分区仅扬声器一个 Select）
    expect(selects[0].querySelector(".vauid-select-value")?.textContent).toBe(
      "默认扬声器",
    );
  });

  it("切换噪声消除 / 自动调节触发 update 持久化", () => {
    render(<SectionHarness section="audio" />);
    fireEvent.click(checkboxByLabel("噪声消除"));
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).noiseSuppression,
    ).toBe(false);
    fireEvent.click(checkboxByLabel("自动调节"));
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).autoAdjust,
    ).toBe(false);
  });

  it("音量增强 tip：0 显示不增强，非 0 显示 +N%（键盘操作 slider 验证联动）", () => {
    render(<SectionHarness section="audio" />);
    expect(screen.getByText("不增强")).toBeTruthy();

    // 音量增强 slider（aria-valuenow=0 的那个）
    const gainSlider = screen
      .getAllByRole("slider")
      .find((el) => el.getAttribute("aria-valuenow") === "0")!;
    fireEvent.keyDown(gainSlider, { key: "ArrowRight" });
    expect(screen.getByText("+1%")).toBeTruthy();
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).gainEnhancement,
    ).toBe(1);
  });
});

describe("VideoSettings 视频分区", () => {
  it("各设置行渲染：Device mock、单页人数 tip、默认值回显", () => {
    render(<SectionHarness section="video" />);
    expect(screen.getByTestId("device-trigger-video")).toBeTruthy();
    expect(screen.getByText("6 人/页")).toBeTruthy();

    const autoCamera = checkboxByLabel("加入会议自动开启摄像头");
    expect(autoCamera.querySelector<HTMLInputElement>("input")!.checked).toBe(
      false,
    );
    const mirror = checkboxByLabel("镜像我的画面");
    expect(mirror.querySelector<HTMLInputElement>("input")!.checked).toBe(
      false,
    );
    const dragSort = checkboxByLabel("允许长按拖拽调整画面位置");
    expect(dragSort.querySelector<HTMLInputElement>("input")!.checked).toBe(
      false,
    );
  });

  it("切换自动开启摄像头触发持久化", () => {
    render(<SectionHarness section="video" />);
    fireEvent.click(checkboxByLabel("加入会议自动开启摄像头"));
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).autoStartCamera,
    ).toBe(true);
  });

  it("单页人数 slider 键盘调整联动 tip 与持久化（1-9 范围）", () => {
    render(<SectionHarness section="video" />);
    const slider = screen.getByRole("slider");
    expect(slider.getAttribute("aria-valuemin")).toBe("1");
    expect(slider.getAttribute("aria-valuemax")).toBe("9");
    expect(slider.getAttribute("aria-valuenow")).toBe("6");

    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(screen.getByText("7 人/页")).toBeTruthy();
    expect(
      JSON.parse(localStorage.getItem("vauid-settings")!).pageSize,
    ).toBe(7);
  });
});

describe("SystemSettings 系统分区", () => {
  it("传入 stats：四类卡片按预设格式化渲染", () => {
    render(
      <SystemSettings
        load={{ cpuCores: 8, memoryTotal: 16, appCpu: 12.5, appMemory: 300 }}
        network={{ bandwidth: 5000, lossRate: 0.5, jitter: 3, rtt: 40, networkType: "wifi" }}
        audio={{ bitrate: 64, inputVolume: 80, outputVolume: 90 }}
        video={{ resolution: "1280×720", frameRate: 30, bitrate: 1200 }}
      />,
    );
    expect(screen.getByText("CPU 核数")).toBeTruthy();
    expect(screen.getByText("8")).toBeTruthy();
    expect(screen.getByText("16 GB")).toBeTruthy();
    expect(screen.getByText("12.5%")).toBeTruthy();
    expect(screen.getByText("300 MB")).toBeTruthy();
    expect(screen.getByText("5000 kbps")).toBeTruthy();
    expect(screen.getByText("0.5%")).toBeTruthy();
    expect(screen.getByText("40 ms")).toBeTruthy();
    expect(screen.getByText("wifi")).toBeTruthy();
    expect(screen.getByText("1280×720")).toBeTruthy();
    expect(screen.getByText("30 fps")).toBeTruthy();
    expect(screen.getByText("1200 kbps")).toBeTruthy();
  });

  it("stats 缺项显示 -；未传 network/audio/video 卡片为空态", () => {
    render(<SystemSettings load={{ cpuCores: 8 }} />);
    const cards = document.querySelectorAll(".vauid-stat-card");
    expect(cards).toHaveLength(4);
    // 未传 stats 的卡片所有 item 值均为 "-"
    const dashCount = cards[1].querySelectorAll(".vauid-stat-card-item-value");
    expect(dashCount).toHaveLength(5);
    for (const el of Array.from(dashCount)) {
      expect(el.textContent).toBe("-");
    }
  });
});

describe("StatCard 基础渲染", () => {
  it("标题 / 图标 / label-value 渲染，value undefined 显示 -", () => {
    render(
      <StatCard
        title="自定义"
        icon={<i data-testid="card-icon" />}
        items={[
          { label: "有值", value: 42 },
          { label: "无值" },
        ]}
        className="extra"
      />,
    );
    expect(screen.getByText("自定义")).toBeTruthy();
    expect(screen.getByTestId("card-icon")).toBeTruthy();
    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("无值").nextElementSibling?.textContent).toBe("-");
    expect(
      document.querySelector(".vauid-stat-card")!.className,
    ).toContain("extra");
  });
});

// 保证 SystemSettings 的轮询采样（performance 兜底）在 jsdom 可挂载卸载不报错
describe("SystemSettings 兜底采样", () => {
  it("不传 load 时内部 performance 采样兜底挂载卸载无异常", async () => {
    const { unmount } = render(<SystemSettings />);
    await waitFor(() => expect(document.querySelectorAll(".vauid-stat-card")).toHaveLength(4));
    expect(() => unmount()).not.toThrow();
  });
});
