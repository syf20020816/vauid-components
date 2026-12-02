//! Tile 媒体组件（VideoTile / AudioTile / AudioLevel / TileWrap）测试
//! 运行：npx vitest run components/tile/__tests__/tileMedia.test.tsx
//! 覆盖：VideoTile bind/unbind 同一元素时机、visible=false → pause / 恢复 → play、
//!       screen-share 修饰类；AudioTile 头像/音频元素/bind-unbind；AudioLevel 四形态
//!       渲染、rAF 驱动绘制、visible=false 跳过绘制、fps 限帧、MediaStream 分析链建立、
//!       卸载取消 rAF；TileWrap 悬浮层四角显隐/默认组件/自定义内容/onClick 透传。
//! 环境说明（均为测试环境适配，不改业务代码）：
//!   1. jsdom 无媒体状态机：spy play/pause 并以 WeakSet 模拟 paused getter；
//!   2. jsdom 无 canvas 2D：getContext stub 为记录调用的空壳；
//!   3. rAF 用手动 pump 驱动（可控时间戳验证限帧/不可见分支）；
//!   4. Web Audio 链 stub：MediaStream / AudioContext / AnalyserNode 注入 globalThis，
//!      srcObject 用 defineProperty 注入（ESM 严格模式下直赋值会抛错）。

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { AudioTile, AudioLevel } from "../audio";
import { VideoTile } from "../video";
import { TileWrap } from "../wrap";
import type { LayoutNode } from "../../layout/types";

// ── 测试环境适配 ─────────────────────────────────────────────

/** 模拟浏览器媒体状态机：play/pause stub 翻转 WeakSet，paused getter 读取 */
const playingEls = new WeakSet<HTMLMediaElement>();

/** canvas 2D 空壳：记录全部绘制调用，覆盖组件用到的 API 面 */
const makeCtx2D = () => {
  const ctx = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    setTransform: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
  };
  return ctx as unknown as CanvasRenderingContext2D &
    Record<string, ReturnType<typeof vi.fn> | string | number>;
};

/** Web Audio 链 stub（实例计数便于断言建链时机） */
class MediaStreamStub {}
class AnalyserNodeStub {
  fftSize = 0;
  smoothingTimeConstant = 0;
  frequencyBinCount = 16;
  getByteFrequencyData = vi.fn();
}
class AudioContextStub {
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
  createAnalyser = vi.fn(() => new AnalyserNodeStub());
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());
}

let ctx2d: ReturnType<typeof makeCtx2D>;
let rafCbs: Array<(t: number) => void> = [];
let originalPaused: PropertyDescriptor | undefined;
const audioCtxInstances: AudioContextStub[] = [];
const analyserInstances: AnalyserNodeStub[] = [];
let playSpy: ReturnType<typeof vi.spyOn> | null = null;
let pauseSpy: ReturnType<typeof vi.spyOn> | null = null;
let getContextSpy: ReturnType<typeof vi.spyOn> | null = null;

const pump = (t: number) => {
  const cbs = rafCbs;
  rafCbs = [];
  for (const cb of cbs) cb(t);
};

beforeEach(() => {
  // 媒体状态机
  originalPaused = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    "paused",
  );
  Object.defineProperty(HTMLMediaElement.prototype, "paused", {
    configurable: true,
    get(this: HTMLMediaElement) {
      return !playingEls.has(this);
    },
  });
  playSpy = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(function (this: HTMLMediaElement) {
      playingEls.add(this);
      return Promise.resolve();
    });
  pauseSpy = vi
    .spyOn(HTMLMediaElement.prototype, "pause")
    .mockImplementation(function (this: HTMLMediaElement) {
      playingEls.delete(this);
    });

  // canvas 2D
  ctx2d = makeCtx2D();
  getContextSpy = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(ctx2d);

  // rAF 手动泵
  rafCbs = [];
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
    rafCbs.push(cb);
    return rafCbs.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    rafCbs = [];
  });

  // Web Audio
  audioCtxInstances.length = 0;
  analyserInstances.length = 0;
  vi.stubGlobal("MediaStream", MediaStreamStub);
  vi.stubGlobal("AnalyserNode", AnalyserNodeStub);
  vi.stubGlobal(
    "AudioContext",
    class extends AudioContextStub {
      constructor() {
        super();
        audioCtxInstances.push(this);
      }
      // 覆盖基类字段：建分析器时同步登记实例，供断言建链时机
      createAnalyser = vi.fn(() => {
        const analyser = new AnalyserNodeStub();
        analyserInstances.push(analyser);
        return analyser;
      });
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  playSpy = null;
  pauseSpy = null;
  getContextSpy = null;
  if (originalPaused) {
    Object.defineProperty(HTMLMediaElement.prototype, "paused", originalPaused);
  }
  document.getElementById("vauid-popup-root")?.remove();
});

// ── fixtures ─────────────────────────────────────────────────

const makeNode = (overrides: Partial<LayoutNode> = {}): LayoutNode =>
  ({
    entity: { id: "u1", label: "张三" },
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    area: "grid",
    page: 0,
    isFocus: false,
    zIndex: 0,
    hidden: false,
    ...overrides,
  }) as unknown as LayoutNode;

/** 创建挂了 srcObject 的媒体元素（供 AudioLevel source ref 使用） */
const makeStreamEl = () => {
  const el = document.createElement("audio");
  Object.defineProperty(el, "srcObject", {
    value: new MediaStreamStub(),
    configurable: true,
  });
  return el;
};

// ── VideoTile ────────────────────────────────────────────────

describe("VideoTile", () => {
  it("挂载即 bind、卸载 unbind，且为同一 video 元素", () => {
    const bind = vi.fn();
    const unbind = vi.fn();
    const { container, unmount } = render(
      <VideoTile bind={bind} unbind={unbind} />,
    );
    const el = container.querySelector("video")!;
    expect(bind).toHaveBeenCalledWith(el);
    expect(unbind).not.toHaveBeenCalled();

    unmount();
    expect(unbind).toHaveBeenCalledWith(el);
  });

  it("visible=false 时 pause 暂停，恢复 true 自动续播", () => {
    const { rerender } = render(<VideoTile />);
    // 挂载时 el.paused（jsdom 初始 true）→ play 被调用
    expect(playSpy).toHaveBeenCalled();
    playSpy!.mockClear();

    rerender(<VideoTile visible={false} />);
    expect(pauseSpy).toHaveBeenCalled();
    pauseSpy!.mockClear();

    rerender(<VideoTile visible={true} />);
    expect(playSpy).toHaveBeenCalled();
  });

  it("screenShare 修饰类与 rest props 透传", () => {
    const { container } = render(
      <VideoTile screenShare data-uid="tile-1" style={{ width: 100 }} />,
    );
    const el = container.querySelector("video") as HTMLVideoElement;
    expect(el.className).toContain("vauid-video-tile");
    expect(el.className).toContain("vauid-screen-share");
    expect(el.getAttribute("data-uid")).toBe("tile-1");
    // muted 为组件内置（React 以 DOM 属性写入，不反映为 attribute）；
    // autoPlay 为 attribute 写入（jsdom 未实现 autoPlay IDL 属性）
    expect(el.muted).toBe(true);
    expect(el.getAttribute("autoplay")).not.toBeNull();
  });

  it("ref 暴露内部 video 元素（useImperativeHandle）", () => {
    const ref = createRef<HTMLVideoElement>();
    const { container } = render(<VideoTile ref={ref} />);
    expect(ref.current).toBe(container.querySelector("video"));
  });
});

// ── AudioTile ────────────────────────────────────────────────

describe("AudioTile", () => {
  it("挂载即 bind、卸载 unbind，且为同一 audio 元素", () => {
    const bind = vi.fn();
    const unbind = vi.fn();
    const { container, unmount } = render(
      <AudioTile bind={bind} unbind={unbind} />,
    );
    const el = container.querySelector("audio")!;
    expect(bind).toHaveBeenCalledWith(el);

    unmount();
    expect(unbind).toHaveBeenCalledWith(el);
  });

  it("无 avatar 时按 name 渲染 Avatar 首字符；avatarSrc 走图片", () => {
    const { container, unmount } = render(<AudioTile name="张三" />);
    expect(container.querySelector(".vauid-avatar")?.textContent).toBe("张");
    unmount();

    const { container: c2 } = render(
      <AudioTile name="张三" avatarSrc="http://x/a.png" />,
    );
    const img = c2.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("http://x/a.png");
    expect(img.getAttribute("alt")).toBe("张三");
  });

  it("自定义 avatar 节点优先于默认 Avatar", () => {
    render(
      <AudioTile name="张三" avatar={<span data-testid="custom-avatar" />} />,
    );
    expect(screen.getByTestId("custom-avatar")).toBeTruthy();
    expect(document.querySelector(".vauid-avatar")).toBeNull();
  });

  it("内置 AudioLevel（voice 形态）与 audio 元素（autoPlay）渲染", () => {
    const { container } = render(<AudioTile name="张三" />);
    expect(container.querySelector(".vauid-audio-level")).toBeTruthy();
    const audio = container.querySelector("audio")!;
    expect(audio.getAttribute("autoplay")).not.toBeNull();
  });
});

// ── AudioLevel ───────────────────────────────────────────────

describe("AudioLevel 渲染形态", () => {
  it.each(["bars", "circle", "wave", "voice"] as const)(
    "variant=%s：容器高度与 canvas 渲染",
    (variant) => {
      const { container } = render(
        <AudioLevel variant={variant} height={64} barCount={16} />,
      );
      const root = container.firstElementChild as HTMLElement;
      expect(root.className).toContain("vauid-audio-level");
      expect(root.style.height).toBe("64px");
      expect(root.querySelector("canvas")).toBeTruthy();
    },
  );

  it("className / style 透传", () => {
    const { container } = render(
      <AudioLevel className="x-level" style={{ marginTop: 4 }} />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("x-level");
    expect(root.style.marginTop).toBe("4px");
  });
});

describe("AudioLevel 绘制循环", () => {
  it("rAF 驱动：simulate 静默模拟下每帧完成绘制（clearRect/fill 调用）", () => {
    render(<AudioLevel barCount={8} />);
    pump(1000);
    expect(ctx2d.clearRect).toHaveBeenCalled();
    expect(ctx2d.fillStyle).toBe("currentColor");
    expect(ctx2d.beginPath).toHaveBeenCalled();
    // 循环保持：tick 每帧自重新排队
    expect(rafCbs.length).toBe(1);
  });

  it("visible=false：循环空转，0 帧绘制", () => {
    render(<AudioLevel visible={false} />);
    pump(1000);
    pump(2000);
    expect(ctx2d.clearRect).not.toHaveBeenCalled();
    // rAF 循环仍在排队（空转不中断）
    expect(rafCbs.length).toBe(1);
  });

  it("fps 限帧：间隔不足跳帧，缓动状态保留、恢复无跳变", () => {
    render(<AudioLevel fps={10} barCount={8} />);
    pump(200); // 首帧：now-lastDraw=200 ≥ 100 → 绘制
    expect(ctx2d.clearRect).toHaveBeenCalledTimes(1);
    pump(250); // 50ms < 100ms → 跳帧
    expect(ctx2d.clearRect).toHaveBeenCalledTimes(1);
    pump(301); // 101ms ≥ 100ms → 绘制
    expect(ctx2d.clearRect).toHaveBeenCalledTimes(2);
  });

  it("MediaStream 源：自动建立分析链（AudioContext + Analyser + resume + 频谱读取）", () => {
    const streamEl = makeStreamEl();
    render(<AudioLevel source={{ current: streamEl } as never} barCount={8} />);
    pump(1000);

    expect(audioCtxInstances.length).toBe(1);
    expect(audioCtxInstances[0].createMediaStreamSource).toHaveBeenCalledWith(
      expect.anything(),
    );
    expect(audioCtxInstances[0].resume).toHaveBeenCalled();
    expect(audioCtxInstances[0].createAnalyser).toHaveBeenCalled();
    expect(analyserInstances.length).toBe(1);
    expect(analyserInstances[0].getByteFrequencyData).toHaveBeenCalledWith(
      expect.any(Uint8Array),
    );
    // 频谱数据全 0 时仍完成绘制（电平兜底 ≥ 0.05）
    expect(ctx2d.clearRect).toHaveBeenCalled();
  });

  it("元素 ref 无流时不建分析链，仅静默模拟", () => {
    const el = document.createElement("audio"); // 无 srcObject
    render(<AudioLevel source={{ current: el } as never} barCount={8} />);
    pump(1000);
    expect(audioCtxInstances.length).toBe(0);
    expect(ctx2d.clearRect).toHaveBeenCalled();
  });

  it("卸载取消 rAF 循环", () => {
    const { unmount } = render(<AudioLevel barCount={8} />);
    unmount();
    expect(rafCbs.length).toBe(0);
    pump(1000); // 卸载后无回调执行，不抛错
  });
});

// ── TileWrap ─────────────────────────────────────────────────

describe("TileWrap", () => {
  it("children 渲染 + 默认悬浮层：左下角显示 node.entity.label，右上角操作区", async () => {
    render(
      <TileWrap node={makeNode()}>
        <div data-testid="tile-content">视频画面</div>
      </TileWrap>,
    );
    expect(screen.getByTestId("tile-content")).toBeTruthy();
    await waitFor(() =>
      expect(
        document.querySelector(".vauid-tile-float--leftBottom")?.textContent,
      ).toContain("张三"),
    );
    expect(document.querySelector(".vauid-tile-float--rightTop")).toBeTruthy();
  });

  it("float.show=false 隐藏对应角落（TileFloat 返回 null）", () => {
    render(
      <TileWrap
        node={makeNode()}
        float={{
          leftTop: { show: false },
          leftBottom: { show: false },
          rightBottom: { show: false },
        }}
      >
        <div>内容</div>
      </TileWrap>,
    );
    expect(document.querySelector(".vauid-tile-float--leftTop")).toBeNull();
    expect(document.querySelector(".vauid-tile-float--leftBottom")).toBeNull();
    expect(document.querySelector(".vauid-tile-float--rightBottom")).toBeNull();
  });

  it("自定义 children 优先于默认悬浮组件", () => {
    render(
      <TileWrap
        node={makeNode()}
        float={{
          leftBottom: { children: <b>自定义名字</b> },
        }}
      >
        <div>内容</div>
      </TileWrap>,
    );
    expect(screen.getByText("自定义名字")).toBeTruthy();
    expect(document.body.textContent).not.toContain("张三");
  });

  it("rightTop 可分别关闭 focus / fullScreen；全关时不渲染该角", () => {
    const { unmount } = render(
      <TileWrap node={makeNode()} float={{ rightTop: { focus: { show: false } } }}>
        <div>内容</div>
      </TileWrap>,
    );
    // focus 关闭但 fullScreen 默认显示 → 该角仍渲染
    expect(document.querySelector(".vauid-tile-float--rightTop")).toBeTruthy();
    unmount();

    render(
      <TileWrap
        node={makeNode()}
        float={{
          rightTop: { focus: { show: false }, fullScreen: { show: false } },
        }}
      >
        <div>内容</div>
      </TileWrap>,
    );
    expect(document.querySelector(".vauid-tile-float--rightTop")).toBeNull();
  });

  it("className / onClick 透传根容器", () => {
    const onClick = vi.fn();
    const { container } = render(
      <TileWrap node={makeNode()} className="my-tile" onClick={onClick}>
        <div>内容</div>
      </TileWrap>,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("vauid-tile-wrap");
    expect(root.className).toContain("my-tile");
    fireEvent.click(root);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("isFocus 节点驱动右上角聚焦态（Focus 默认组件渲染）", () => {
    render(
      <TileWrap node={makeNode({ isFocus: true })}>
        <div>内容</div>
      </TileWrap>,
    );
    const rightTop = document.querySelector(".vauid-tile-float--rightTop")!;
    expect(rightTop.childElementCount).toBeGreaterThan(0);
  });
});
