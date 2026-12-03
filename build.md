# vauid-components 构建与 npm 发布指南

> 面向场景：把组件库打包成 npm 包并发布到 registry。
> 第 1 节是**一次性前置修复**（当前工程尚未配置，直接 `pnpm build` 会失败），第 2-6 节是日常发布流程。

---

## 1. 一次性前置修复（首次发布前必须完成）

### 1.1 vite lib 入口与产物结构

现状问题：`vite.config.ts#L17` 的 lib 入口是 `src/index.ts`，该文件不存在（真实 barrel 在 [components/index.ts](./components/index.ts)），`pnpm build` 直接报 `UNRESOLVED_ENTRY`。

把 `vite.config.ts` 的 `build` 段整体替换为：

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

/**
 * 合并所有分片 css 为单一产物 dist/vauid-components.css。
 * vite 8（rolldown）下 cssCodeSplit:false 与 preserveModules 不兼容
 * （INVALID_OPTION: output.codeSplitting），改为保留 css 拆分、构建期合并：
 * 组件样式均为类规则、无顺序依赖，拼接安全。
 */
const mergeCssPlugin = (): Plugin => ({
  name: 'merge-css',
  // 参数类型由 Plugin 的 hook 签名推断（NormalizedOutputOptions / OutputBundle）
  generateBundle(_options, bundle) {
    const cssFiles = Object.values(bundle).filter(
      (f): f is Extract<(typeof bundle)[string], { type: 'asset' }> =>
        f.type === 'asset' && f.fileName.endsWith('.css'),
    );
    if (cssFiles.length === 0) return;
    const merged = cssFiles.map((f) => String(f.source)).join('\n');
    for (const f of cssFiles) {
      delete bundle[f.fileName];
    }
    this.emitFile({
      type: 'asset',
      fileName: 'vauid-components.css',
      source: merged,
    });
  },
})

export default defineConfig({
  plugins: [react(), mergeCssPlugin()],
  resolve: {
    alias: {
      'vauid-components': resolve(__dirname, './components'),
    },
  },
  build: {
    lib: {
      // 真实 barrel：组件统一从这里导出
      entry: resolve(__dirname, 'components/index.ts'),
      // 仅 ESM：preserveModules（code-splitting）与 UMD/IIFE 不兼容
      formats: ['es'],
      cssFileName: 'vauid-components',
    },
    rollupOptions: {
      // 所有 node_modules 依赖（含传递依赖）一律外部化。
      // 顶层包清单方式会漏传递依赖（如 yjs 的 @ungap/structured-clone 被打进产物）
      external: (id) => id.includes('/node_modules/'),
      output: {
        // 保留模块目录结构：dist/** 与源码 components/** 一一对应，
        // 支持使用方深路径导入（vauid-components/std、vauid-components/prejoin/hooks/...）
        preserveModules: true,
        preserveModulesRoot: 'components',
        entryFileNames: '[name].js',
        // lib 模式默认把 codeSplitting 设为 false，与 preserveModules 不兼容，显式还原
        codeSplitting: true,
        globals: { react: 'React', 'react-dom': 'ReactDOM' },
      },
    },
    // css 合并由 mergeCssPlugin 完成；lib 模式默认 cssCodeSplit:false
    // 会触发上面的 INVALID_OPTION，必须显式开启拆分
    cssCodeSplit: true,
    // 关闭 public 目录复制（favicon.svg 等文档资源不属于库产物）；
    // outDir 清理由 build script 的 rm -rf 完成——默认 emptyOutDir 会把
    // tsc 先行产出的 dist/types 一并清掉
    copyPublicDir: false,
    emptyOutDir: false,
  },
})
```

踩坑记录（vite 8 / rolldown）：

1. `cssCodeSplit: false` 与 `preserveModules` 不兼容（`INVALID_OPTION: output.codeSplitting`）→ css 拆分 + 插件合并
2. lib 模式内部强制 `codeSplitting: false`，需在 `output` 显式还原 `true`
3. UMD/IIFE 格式与 code-splitting 不兼容 → `formats: ['es']`
4. external 用顶层包清单会漏**传递依赖**（`dist/node_modules/.pnpm` 混入产物）→ 改按路径判断
5. 默认 `emptyOutDir` 会清掉 tsc 先行产出的 `dist/types` → script 里 `rm -rf dist` + `emptyOutDir: false`

要点：

- **preserveModules** 是关键：文档 demo 与现有用法大量使用深路径（`vauid-components/std`、`vauid-components/prejoin/hooks/useVideoPreview` 等），单文件 bundle 无法满足；保留目录结构后产物与源码路径一一对应。
- **全依赖 external**：组件库不打包任何依赖（react、yjs、konva 等都留给使用方安装），避免多实例（React context 断裂、Yjs doc 不同步）。
- **cssCodeSplit: false**：所有 scss 编译进单一 `dist/vauid-components.css`，使用方 `import 'vauid-components/dist/vauid-components.css'` 一次引入。

### 1.2 类型声明（d.ts）产物

现状问题：`tsconfig.app.json` 无 `declaration`，`tsc -b` 不产出类型文件。

新建 `tsconfig.build.json`（继承 app 配置，只做声明产出）：

```json
{
  "extends": "./tsconfig.app.json",
  "compilerOptions": {
    "composite": false,
    "declaration": true,
    "emitDeclarationOnly": true,
    "declarationMap": true,
    "noEmit": false,
    "outDir": "dist/types",
    "rootDir": "components"
  },
  "include": ["components"],
  "exclude": [
    "components/**/__tests__/**",
    "components/**/demo.tsx",
    "components/**/*.test.*"
  ]
}
```

> `rootDir: components` 使 d.ts 路径与 `preserveModulesRoot` 对齐（`dist/types/index.d.ts` ↔ `dist/components/index.js`）。若 `tsconfig.app.json` 的 `include` 含 `src/`，build 配置只保留 `components`。

### 1.3 package.json 修复

现状问题：`"private": true`（publish 直接被拒）、无 `main/module/types/exports`、依赖分类错误（dumi/sass/react-markdown 会被装到使用方）。

需要修改的字段：

```jsonc
{
  // 1. 去掉 "private": true（publish 硬阻塞）
  // "private": true,

  // 2. 版本从 0.0.0 起步（首发建议 0.1.0）
  "version": "0.1.0",

  // 3. 入口与 exports（深路径导入必须支持）
  //    preserveModules 产物无 components 前缀层：dist/index.js ↔ components/index.ts
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/types/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "default": "./dist/index.js"
    },
    "./package.json": "./package.json",
    "./dist/*": "./dist/*",
    // 深路径：vauid-components/std → dist/std（bundler 的 directory index 自动补全）
    "./*": "./dist/*"
  },

  // 4. 依赖分类（关键）：
  //    react/react-dom → peerDependencies（宿主提供，避免双实例）
  //    dumi/sass/react-markdown → devDependencies（纯构建/文档用，components 源码零引用 react-markdown）
  "dependencies": {
    "@radix-ui/react-dropdown-menu": "^2.1.18",
    "@rc-component/trigger": "^3.9.1",
    "@rc-component/util": "^1.11.1",
    "konva": "^10.3.2",
    "lucide-react": "^1.24.0",
    "react-konva": "^19.2.5",
    "y-protocols": "^1.0.7",
    "yjs": "^13.6.33"
  },
  "peerDependencies": {
    "react": ">=19",
    "react-dom": ">=19"
  },

  // 5. 构建脚本：清空产物 → 先产 d.ts 再打 bundle
  //    （emptyOutDir 已关，必须手动 rm，否则 types 被上轮产物污染/混淆）
  "scripts": {
    "build": "rm -rf dist && tsc -p tsconfig.build.json && vite build"
  }
}
```

> 依赖分类速记：**运行时被 import 的进 `dependencies`**（konva/lucide/yjs/rc/radix），**宿主注入的进 `peerDependencies`**（react 系），**仅构建/文档用的进 `devDependencies`**（dumi/sass/react-markdown/@types/eslint/vitest 全家）。

### 1.4 验证修复完成

```bash
pnpm build && ls dist
# 预期结构：
# dist/index.js                   （ESM barrel）
# dist/<模块>/...                 （保留目录结构的模块，与 components/** 镜像）
# dist/types/index.d.ts           （类型入口）
# dist/vauid-components.css       （汇总样式）
```

> 顺带说明：`components/remote-support` 曾因同目录 `index.ts`（桶）与 `index.tsx`（组件）同名导致 tsc 声明产出冲突（TS5056），桶文件已改名 `exports.ts`——新增模块时避免 index.ts/index.tsx 同名共存。

---

## 2. 发布前检查清单

每次发布前过一遍：

```bash
npx tsc --noEmit        # 类型零错误
pnpm run test:coverage  # 测试全过（当前 373 例基线）
pnpm docs:build         # 文档站可构建（demo 即验收用例）
pnpm build              # 库构建成功
```

人工确认：

- [ ] 有无新增第三方依赖未加入 `externalDeps`（漏了会被打进 bundle，产物体积暴涨）
- [ ] 新增导出是否已在 `components/index.ts` barrel（漏导出 → 使用方拿到 undefined，参考 DeviceTrigger 曾踩的坑）
- [ ] `git status` 干净、在 `main` 分支（发布提交不留脏工作区）

---

## 3. 构建

```bash
pnpm build
```

产物说明（`files: ["dist"]` 已限定发布内容，只有 dist 进包）：

| 产物 | 说明 |
|---|---|
| `dist/components/**.js` | ESM 模块（preserveModules，含深度路径） |
| `dist/types/**.d.ts` | 类型声明（与 js 路径镜像） |
| `dist/vauid-components.css` | 全部组件样式（scss 编译产物） |

---

## 4. 发布前本地验证（强烈建议）

### 4.1 检查包内容

```bash
npm pack --dry-run
# 检查输出清单：只应包含 dist/**、package.json、README；
# 不应出现 src/、docs/、spec/、coverage/、components/（源码目录）
```

### 4.2 本地安装试用

```bash
# 方式 A：file: 引用（在任意测试工程里）
pnpm add /Users/lizhi/Desktop/work/vauid-components

# 方式 B：npm pack 出 tgz 后安装（推荐，与真实安装行为一致）
npm pack  # 生成 vauid-components-0.x.y.tgz
cd /path/to/test-project && pnpm add /path/to/vauid-components-0.x.y.tgz
```

测试工程验证三项：

1. `import { VideoTile } from 'vauid-components'` 主入口可用、TS 类型有提示
2. `import { useVideoPreview } from 'vauid-components/prejoin/hooks/useVideoPreview'` 深路径可用
3. `import 'vauid-components/dist/vauid-components.css'` 样式生效

> 也可以用 verdaccio 起本地 registry 走完整 `npm publish` 流程（验证 OTP/权限等真实行为）：`npx verdaccio`，然后 `npm publish --registry http://localhost:4873`。

---

## 5. 版本管理

语义化版本（当前 0.x 阶段）：

| 变更类型 | 命令 | 说明 |
|---|---|---|
| 破坏性变更（0.x 阶段） | `npm version minor` | 0.1.0 → 0.2.0；进 1.0 后改用 major |
| 新功能 | `npm version patch` | 0.1.0 → 0.1.1 |
| 修复 | `npm version patch` | — |
| 预发布 | `npm version prepatch --preid=beta` | 0.1.1-beta.0 |

约定：

- `npm version` 会自动打 git tag（`v0.x.y`）并 commit，记得 `git push --follow-tags`
- 版本号以 git tag 为准回溯，避免手改 package.json 忘记打 tag
- 单人维护暂不引入 changesets；多人协作或需要 changelog 自动化时再评估

---

## 6. 发布

### 6.1 首次发布

```bash
npm whoami                    # 确认已登录（没有则 npm login）
npm owner ls vauid-components # 确认包未被占用（首次返回 ERR! 404 属正常）
pnpm build                    # 确保产物最新
npm publish --tag beta        # 首发建议挂 beta 标签，验证后再转正
```

> `--tag beta` 的意义：不挂标签的发布会成为 `latest`。0.x 阶段先用 beta 让使用者显式安装（`pnpm add vauid-components@beta`），API 稳定后发一个不带 tag 的正式版（自动成为 latest）。

### 6.2 日常发布

```bash
git checkout main && git pull
# ...改动、检查清单（第 2 节）、commit...
npm version patch             # 或 minor / prepatch --preid=beta
git push --follow-tags
pnpm build
npm publish                   # 版本号与刚打的 tag 一致
```

### 6.3 常见问题

| 现象 | 原因与处理 |
|---|---|
| `EPUBLISHCONFLICT` / `cannot publish over` | 版本号已存在：npm 包同版本不可重发，`npm version patch` 升号后重试 |
| `ENEEDAUTH` / 403 | 登录过期（`npm login`）或无权限（公司 registry 需确认 scope 白名单） |
| 需要双因子验证 | 终端会提示 OTP：`npm publish --otp=123456` |
| 忘了 `--tag beta` 已经发了 | `npm dist-tag add vauid-components@0.x.y latest` 把 latest 指回稳定版即可，无需撤包 |
| 发布了敏感/错误内容 | 72 小时内 `npm unpublish vauid-components@0.x.y`；超过时限用 `npm deprecate` 标记废弃 |
| 使用方报 React 多实例 | 检查 `peerDependencies` 是否配置、`external` 是否漏掉 react 系 |

---

## 7. CI 自动发布（可选，暂缓）

稳定后可在 GitHub Actions 加 release 流程（打 tag 触发 → build → npm publish，token 用 `NPM_TOKEN` secret）。当前阶段手动发布即可，避免半成品流程误发。

---

## 附：本次未发布前排查过的阻塞项备忘（已在上文修复方案中覆盖）

| # | 阻塞项 | 对应修复 |
|---|---|---|
| 1 | vite 入口 `src/index.ts` 不存在，build 失败 | §1.1 |
| 2 | `"private": true`，publish 被拒 | §1.3 |
| 3 | 无 `main/module/types/exports`，深路径不可用 | §1.3 |
| 4 | 无 d.ts 产物 | §1.2 |
| 5 | react/react-dom 在 dependencies（双实例风险） | §1.3 |
| 6 | dumi/sass/react-markdown 在 dependencies（污染使用方） | §1.3 |
