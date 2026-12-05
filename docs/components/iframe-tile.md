---
title: IframeTile 内嵌网页 Tile
order: 15
---

# IframeTile 内嵌网页 Tile

在布局 Tile 内嵌入受控 iframe（如文档、看板、网页）。内置四层安全策略：src 协议白名单、sandbox 沙箱隔离、postMessage 双向 origin 校验、非可视区卸载。

## 基础用法

```tsx
import { IframeTile } from 'vauid-components';

export default () => (
  <div style={{ width: 320, height: 240 }}>
    <IframeTile
      src="https://example.com"
      title="示例页面"
      style={{ width: '100%', height: '100%' }}
    />
  </div>
);
```

## postMessage 通信

`ref` 暴露 `postMessage(message, targetOrigin?)` 方法，发送前校验目标 origin 在 `postMessageOrigins` 白名单内，不在则 `console.warn` 且不发送（防数据外泄到任意 origin）；`targetOrigin` 缺省时取 iframe 自身 `src` 的 origin。接收方向通过 `onMessage` 回调，`event.origin` 同样经白名单校验，不匹配的消息直接丢弃：

```tsx
import { useRef } from 'react';
import { IframeTile, type IframeTileRef } from 'vauid-components';

export default () => {
  const tileRef = useRef<IframeTileRef>(null);
  return (
    <div style={{ width: 320 }}>
      <div style={{ width: '100%', height: 200, marginBottom: 12 }}>
        <IframeTile
          ref={tileRef}
          src="https://example.com"
          title="通信示例"
          postMessageOrigins={['https://example.com']}
          onMessage={(event) => console.log('来自 iframe:', event.data)}
        />
      </div>
      {/* 空白名单（默认）时发送与接收均不生效 */}
      <button onClick={() => tileRef.current?.postMessage({ type: 'ping' })}>
        发送 ping
      </button>
    </div>
  );
};
```

iframe 内页面接收与回复的方式（嵌入页侧代码）：

```ts
// 嵌入页：接收宿主消息
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://host.example.com') return; // 嵌入页侧也需自行校验来源
  console.log('来自宿主:', event.data);
  event.source?.postMessage({ type: 'pong' }, event.origin); // 回复时指定具体 origin，不要用 '*'
});
```

## 非可视区卸载（懒加载 / 暂停）

iframe 没有 pause 能力，「卸载」是最强的暂停策略：`visible=false` 时整个 iframe 从 DOM 摘除，浏览器停止加载与执行，恢复可见后重新挂载并重新加载 `src`。布局场景可传 `visible={!node.hidden}`。此外 iframe 默认 `loading="lazy"`，视口外时浏览器延迟加载：

```tsx
import { useState } from 'react';
import { IframeTile } from 'vauid-components';

export default () => {
  const [visible, setVisible] = useState(true);
  return (
    <div style={{ width: 320 }}>
      <div style={{ width: '100%', height: 200, marginBottom: 12 }}>
        <IframeTile
          src="https://example.com"
          title="懒加载示例"
          visible={visible}
          style={{ width: '100%', height: '100%' }}
        />
      </div>
      <label>
        <input
          type="checkbox"
          checked={visible}
          onChange={(e) => setVisible(e.target.checked)}
        />
        可见（取消勾选后 iframe 卸载，重新勾选会重新加载）
      </label>
    </div>
  );
};
```

## 安全说明

### src 协议限制

`src` 仅允许 `http` / `https` 协议；`javascript:` / `data:` / `blob:` 与空串等非法值直接拒绝渲染，并 `console.warn` 说明原因。`https://example.com` 之外的自定义协议嵌入属于脚本注入风险面。

### sandbox 隔离（默认不含 allow-same-origin）

默认 `sandbox="allow-scripts"`——嵌入页可执行脚本，但与宿主保持跨域隔离（无同源访问、无 Cookie/存储共享）。**注意：`allow-scripts` 与 `allow-same-origin` 并存等于没有沙箱**（嵌入页可执行脚本并访问宿主 origin），组件在两者同时出现时 `console.warn` 提示，但仍按传入值渲染，是否放行由使用方确认。

### origin 白名单双向校验

- `postMessageOrigins` 为空数组（默认）时**完全静默**：不发送任何消息、不监听任何消息（没有白名单 = 不信任任何来源）；
- 发送（`ref.postMessage`）：目标 origin 不在白名单内则 `console.warn` 且不发送；
- 接收（`onMessage`）：`event.origin` 不在白名单内的消息直接丢弃，不进入回调。

### 通配语义

| 模式 | 命中 | 不命中 |
|------|------|--------|
| `https://a.example.com`（精确） | 仅完全相同的 origin | 任意其它 origin |
| `*`（全通配） | 任意 origin | - |
| `https://*.example.com`（子域通配） | `https://a.example.com`、`https://a.b.example.com` | `https://example.com`（裸域需显式加入）、其它 scheme、`https://example.com.evil.com` |

## API

| 属性 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `src` | `string` | - | iframe 地址，仅允许 http/https 协议，`javascript:` / `data:` / `blob:` 拒绝渲染并警告 |
| `sandbox` | `string` | `"allow-scripts"` | 沙箱 token 白名单；`allow-scripts` + `allow-same-origin` 并存等于无沙箱，组件会 `console.warn` |
| `postMessageOrigins` | `string[]` | `[]` | 允许双向 postMessage 的 origin 白名单；空数组不发送也不接收；支持 `'*'` 与 `'https://*.example.com'` 通配 |
| `visible` | `boolean` | `true` | 可见性：false 时卸载 iframe（非可视区卸载，恢复可见重新加载 src）；布局场景传 `visible={!node.hidden}` |
| `title` | `string` | - | iframe 无障碍标题（映射到 `<iframe title>`） |
| `onMessage` | `(event: MessageEvent) => void` | - | 接收 iframe 内页面消息；`event.origin` 经白名单校验后回调 |
| `loading` | `"eager" \| "lazy"` | `"lazy"` | 懒加载：视口外时浏览器延迟加载 src |

其余属性透传给 `<iframe>` 元素；`ref` 暴露 `IframeTileRef`（仅含 `postMessage` 方法，不透出底层元素，避免绕过白名单直发）。
