import {
  forwardRef,
  useImperativeHandle,
  useEffect,
  useRef,
  type IframeHTMLAttributes,
} from "react";

import "./index.scss";
import { useCls } from "../std/hooks/cls";

export interface IframeTileProps extends IframeHTMLAttributes<HTMLIFrameElement> {
  /** iframe 地址（仅允许 http/https 协议，javascript:/data:/blob: 直接拒绝渲染并 console.warn） */
  src: string;
  /**
   * iframe 沙箱 token 白名单（空格分隔）；默认 "allow-scripts"，不含 allow-same-origin（隔离优先）。
   * 注意：allow-scripts + allow-same-origin 并存等于没有沙箱，组件在两者同时出现时 console.warn 提示
   */
  sandbox?: string;
  /**
   * 允许双向 postMessage 的目标 origin 白名单；空数组（默认）= 不发送任何消息、不接收任何消息。
   * 支持 '*' 全通配与 'https://*.example.com' 子域前缀通配（见 isOriginAllowed 注释）
   */
  postMessageOrigins?: string[];
  /**
   * 可见性：false 时整个 iframe 摘除（返回 null），浏览器停止加载与执行，恢复可见后重挂载重新加载 src。
   * iframe 没有 pause 能力，「非可视区卸载」是最强的暂停策略（对齐 VideoTile 的 visible 语义）；
   * 布局场景可传 visible={!node.hidden}。默认 true
   */
  visible?: boolean;
  /** iframe 标题（无障碍必需，映射到 <iframe title>） */
  title?: string;
  /** 接收 iframe 内页面消息：event.origin 校验通过白名单后才回调；白名单为空时不监听 */
  onMessage?: (event: MessageEvent) => void;
}

/** ref 句柄：不透出底层元素，只暴露经白名单校验的 postMessage，避免绕过安全策略直发 */
export interface IframeTileRef {
  /**
   * 向 iframe 内容窗口发送消息；targetOrigin 缺省时取 iframe src 的 origin（最受限的合理默认）。
   * 发送前校验目标 origin 在 postMessageOrigins 白名单内，不在则 console.warn 且不发送
   */
  postMessage: (message: unknown, targetOrigin?: string) => void;
}

/**
 * 校验 iframe src 协议：仅允许 http/https。
 * javascript:/data:/blob: 等危险协议与空串/非法 URL 一律拒绝（返回 false）
 */
export const assertIframeSrc = (src: string): boolean => {
  try {
    const { protocol } = new URL(src);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * 解析 sandbox token 白名单风险：allow-scripts 与 allow-same-origin 并存时，
 * 沙箱内页面可执行脚本并访问宿主 origin，等于没有沙箱——返回警告文案，否则返回 null
 */
export const resolveSandboxWarning = (sandbox: string): string | null => {
  const tokens = sandbox.split(/\s+/).filter(Boolean);
  const hasScripts = tokens.includes("allow-scripts");
  const hasSameOrigin = tokens.includes("allow-same-origin");
  if (hasScripts && hasSameOrigin) {
    return "[IframeTile] sandbox 同时包含 allow-scripts 与 allow-same-origin，等于没有沙箱（嵌入页可执行脚本并访问宿主 origin），请确认这是有意为之";
  }
  return null;
};

/**
 * origin 白名单匹配：
 * - 空白名单一律 false（不信任任何来源）
 * - '*' 全通配，允许全部 origin
 * - 'https://*.example.com' 子域前缀通配：命中 'https://a.example.com'、'https://a.b.example.com'，
 *   不命中 'https://example.com'（裸域需显式加入白名单）与其它 scheme
 * - 其余为精确匹配
 */
export const isOriginAllowed = (
  origin: string,
  whitelist: string[],
): boolean => {
  if (whitelist.length === 0) return false;
  if (whitelist.includes("*")) return true;
  return whitelist.some((pattern) => {
    if (pattern === origin) return true;
    const star = pattern.indexOf("*");
    if (star === -1) return false;
    // 前缀通配：'*' 前后为固定前缀/后缀，中间至少 1 个字符（即至少存在一级子域）
    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);
    return (
      origin.startsWith(prefix) &&
      origin.endsWith(suffix) &&
      origin.length > prefix.length + suffix.length
    );
  });
};

/** 从 src 解析 origin；空串/非法 URL 返回 null */
const resolveSrcOrigin = (src: string): string | null => {
  try {
    return new URL(src).origin;
  } catch {
    return null;
  }
};

/**
 * # IframeTile - 内嵌网页 Tile
 * 在布局 Tile 内嵌入受控 iframe（如文档/看板/网页），安全策略：
 * - src 仅允许 http/https，危险协议直接拒绝渲染；
 * - 默认 sandbox="allow-scripts"（隔离优先），allow-scripts + allow-same-origin 并存时警告；
 * - postMessage 双向通信均经 origin 白名单校验，空白名单 = 完全静默；
 * - visible=false 时整体卸载（iframe 无 pause，卸载是最强的「暂停」）。
 */
export const IframeTile = forwardRef<IframeTileRef, IframeTileProps>(
  (
    {
      src,
      sandbox = "allow-scripts",
      postMessageOrigins = [],
      visible = true,
      // 默认懒加载：非可视区（视口外）时浏览器延迟加载 src，对齐「非可视区懒加载」验收语义
      loading = "lazy",
      onMessage,
      className,
      ...props
    },
    ref,
  ) => {
    const { cls } = useCls("iframe-tile", className);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const srcValid = assertIframeSrc(src);

    useEffect(() => {
      // src 非法时不渲染 iframe，仅告警说明原因（渲染期间保持纯净，警告放 effect）
      if (!srcValid) {
        console.warn(
          `[IframeTile] src "${src}" 非法：仅允许 http/https 协议（javascript:/data:/blob: 会带来脚本注入风险），已拒绝渲染`,
        );
      }
    }, [srcValid, src]);

    useEffect(() => {
      const warning = resolveSandboxWarning(sandbox);
      if (warning) console.warn(warning);
    }, [sandbox]);

    // 接收消息：origin 不在白名单内的消息直接丢弃，不进入回调（防任意页面探测）
    useEffect(() => {
      if (!onMessage || postMessageOrigins.length === 0) return;
      const handler = (event: MessageEvent) => {
        if (!isOriginAllowed(event.origin, postMessageOrigins)) return;
        onMessage(event);
      };
      window.addEventListener("message", handler);
      return () => window.removeEventListener("message", handler);
    }, [onMessage, postMessageOrigins]);

    useImperativeHandle(
      ref,
      () => ({
        postMessage: (message, targetOrigin) => {
          const win = iframeRef.current?.contentWindow;
          if (!win) return;
          // targetOrigin 缺省时取 iframe 自身 src 的 origin，仍需通过白名单校验
          const origin = targetOrigin ?? resolveSrcOrigin(src);
          if (!origin || !isOriginAllowed(origin, postMessageOrigins)) {
            console.warn(
              `[IframeTile] postMessage 目标 origin "${origin ?? "unknown"}" 不在 postMessageOrigins 白名单内，已阻止发送`,
            );
            return;
          }
          win.postMessage(message, origin);
        },
      }),
      // 白名单为数组，引用变更即重建句柄，保证校验始终读到最新配置
      [src, postMessageOrigins],
    );

    // 不可见 → 整体卸载（浏览器停止加载与执行，重挂载重新加载 src）；src 非法 → 拒绝渲染
    if (!visible || !srcValid) return null;

    return (
      <iframe
        className={cls}
        ref={iframeRef}
        sandbox={sandbox}
        loading={loading}
        {...props}
      />
    );
  },
);

IframeTile.displayName = "IframeTile";
