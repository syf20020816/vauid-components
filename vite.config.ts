import { defineConfig, type Plugin } from 'vite'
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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), mergeCssPlugin()],
  resolve: {
    // 与 .dumirc.ts / tsconfig.app.json paths 保持一致，
    // 使 `vauid-components/...` 在 vite dev/build 下也能解析到 ./components/...
    alias: {
      'vauid-components': resolve(__dirname, './components'),
    },
  },
  build: {
    lib: {
      // 真实 barrel：组件统一从这里导出（旧 src/index.ts 不存在，曾致 build 失败）
      entry: resolve(__dirname, 'components/index.ts'),
      // 仅 ESM：preserveModules（code-splitting）与 UMD/IIFE 不兼容；
      // 消费方式以 ESM/bundler 为主，无需 UMD 兜底
      formats: ['es'],
      // 汇总 css 产物名：dist/vauid-components.css
      cssFileName: 'vauid-components',
    },
    rollupOptions: {
      // 所有 node_modules 依赖（含传递依赖）一律外部化：resolved id 含 node_modules 即外部。
      // 顶层包清单方式会漏传递依赖（如 yjs 的 @ungap/structured-clone 被打进产物）。
      external: (id) => id.includes('/node_modules/'),
      output: {
        // 保留模块目录结构：dist/components/** 与源码 components/** 一一对应，
        // 支持使用方深路径导入（vauid-components/std、vauid-components/prejoin/hooks/...）
        preserveModules: true,
        preserveModulesRoot: 'components',
        entryFileNames: '[name].js',
        // lib 模式默认把 codeSplitting 设为 false，与 preserveModules 不兼容，显式还原
        codeSplitting: true,
        globals: { react: 'React', 'react-dom': 'ReactDOM' },
      },
    },
    // css 合并由 mergeCssPlugin 完成。
    // 注意：lib 模式默认 cssCodeSplit:false 会翻译成 rolldown 的 output.codeSplitting:false，
    // 与 preserveModules 不兼容（INVALID_OPTION），必须显式开启拆分
    cssCodeSplit: true,
    // 关闭 public 目录复制（favicon.svg 等文档资源不属于库产物）；
    // outDir 清理由 build script 的 rm -rf 完成——默认 emptyOutDir 会把
    // tsc 先行产出的 dist/types 一并清掉
    copyPublicDir: false,
    emptyOutDir: false,
  },
})
