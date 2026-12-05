//! Tile.Iframe 单测
//! 运行：npx vitest run components/tile/__tests__/iframeTile.test.ts
//! 覆盖：src 协议白名单（http/https 通过，javascript:/data:/blob:/空串拒绝）、
//!       sandbox allow-scripts + allow-same-origin 并存警告（含顺序无关/单 token/无 token）、
//!       origin 白名单匹配（精确匹配、'*' 全通配、'https://*.example.com' 子域前缀通配、空名单全拒）
//! 只测纯逻辑（vitest 4 裸 node 环境，无 DOM / React 渲染），直接 import iframe.tsx 导出的纯函数

import { describe, expect, it } from "vitest";
import {
  assertIframeSrc,
  isOriginAllowed,
  resolveSandboxWarning,
} from "../iframe";

describe("assertIframeSrc / src 协议白名单", () => {
  it("http / https 通过", () => {
    expect(assertIframeSrc("https://example.com")).toBe(true);
    expect(assertIframeSrc("http://localhost:3000/path")).toBe(true);
    expect(assertIframeSrc("https://example.com/docs?a=1#anchor")).toBe(true);
    // URL 解析后协议统一小写
    expect(assertIframeSrc("HTTPS://EXAMPLE.COM")).toBe(true);
  });

  it("javascript: / data: / blob: 拒绝", () => {
    expect(assertIframeSrc("javascript:alert(1)")).toBe(false);
    expect(assertIframeSrc("JAVASCRIPT:alert(1)")).toBe(false);
    expect(assertIframeSrc("data:text/html,<h1>x</h1>")).toBe(false);
    expect(assertIframeSrc("blob:https://example.com/9d1d6d3e")).toBe(false);
  });

  it("空串 / 非法 URL / 相对路径拒绝", () => {
    expect(assertIframeSrc("")).toBe(false);
    expect(assertIframeSrc("not a url")).toBe(false);
    expect(assertIframeSrc("/relative/path")).toBe(false);
    expect(assertIframeSrc("//example.com/page")).toBe(false);
  });
});

describe("resolveSandboxWarning / sandbox 风险组合", () => {
  it("allow-scripts + allow-same-origin 并存返回警告文案（顺序无关）", () => {
    expect(resolveSandboxWarning("allow-scripts allow-same-origin")).toBeTypeOf(
      "string",
    );
    expect(
      resolveSandboxWarning("allow-same-origin allow-scripts"),
    ).toBeTypeOf("string");
    expect(
      resolveSandboxWarning("allow-forms allow-scripts allow-same-origin"),
    ).toBeTypeOf("string");
  });

  it("单 token / 无 token 不警告", () => {
    expect(resolveSandboxWarning("allow-scripts")).toBeNull();
    expect(resolveSandboxWarning("allow-same-origin")).toBeNull();
    expect(resolveSandboxWarning("")).toBeNull();
    expect(resolveSandboxWarning("allow-forms allow-popups")).toBeNull();
  });

  it("警告文案包含 allow-same-origin 风险说明", () => {
    const warning = resolveSandboxWarning("allow-scripts allow-same-origin");
    expect(warning).toContain("allow-same-origin");
    expect(warning).toContain("没有沙箱");
  });
});

describe("isOriginAllowed / origin 白名单匹配", () => {
  it("精确匹配：命中与未命中", () => {
    const whitelist = ["https://a.example.com", "https://b.example.com"];
    expect(isOriginAllowed("https://a.example.com", whitelist)).toBe(true);
    expect(isOriginAllowed("https://b.example.com", whitelist)).toBe(true);
    expect(isOriginAllowed("https://c.example.com", whitelist)).toBe(false);
    // 前缀相似的 origin 不因字符串前缀误命中
    expect(isOriginAllowed("https://a.example.com.evil.com", whitelist)).toBe(
      false,
    );
  });

  it("空名单一律拒绝（'*' origin 也不放行）", () => {
    expect(isOriginAllowed("https://a.example.com", [])).toBe(false);
    expect(isOriginAllowed("*", [])).toBe(false);
  });

  it("'*' 全通配允许任意 origin", () => {
    expect(isOriginAllowed("https://a.example.com", ["*"])).toBe(true);
    expect(isOriginAllowed("http://localhost:3000", ["*"])).toBe(true);
    // 与精确项混用时 '*' 优先放行
    expect(isOriginAllowed("https://anything.net", ["*", "https://a.com"])).toBe(
      true,
    );
  });

  it("'https://*.example.com' 子域前缀通配：命中任意层级子域", () => {
    const whitelist = ["https://*.example.com"];
    expect(isOriginAllowed("https://a.example.com", whitelist)).toBe(true);
    expect(isOriginAllowed("https://a.b.example.com", whitelist)).toBe(true);
  });

  it("子域通配不命中裸域、其它 scheme 与钓鱼域", () => {
    const whitelist = ["https://*.example.com"];
    // 裸域需显式加入白名单
    expect(isOriginAllowed("https://example.com", whitelist)).toBe(false);
    // scheme 不同不命中
    expect(isOriginAllowed("http://a.example.com", whitelist)).toBe(false);
    // 仅后缀相同不命中（'*' 之前必须有协议前缀 + 至少一个子域字符）
    expect(isOriginAllowed("https://notexample.com", whitelist)).toBe(false);
    expect(isOriginAllowed("https://example.com.evil.com", whitelist)).toBe(
      false,
    );
  });
});
