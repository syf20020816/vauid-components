import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// vitest 4 复用 vite.config.ts 的 plugins / resolve.alias（vauid-components → ./components），
// 这里只叠加 test 相关配置，避免复制 alias 导致两份配置漂移。
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      coverage: {
        provider: 'v8',
        include: ['components/**'],
        exclude: [
          '**/__tests__/**',
          '**/*.d.ts',
          // 纯 token / 样式文件，无逻辑分支
          'components/style/**',
          '**/index.scss',
          // 非代码文件（coverage all 模式下 glob 会扫到，解析失败产生噪声日志）
          '**/.DS_Store',
          '**/*.md',
          // 仅 re-export 的桶文件，不承载逻辑。
          // 注意：不能用 '**/index.ts' 通配——vitest 4 的排除匹配会连带排除
          // 承载组件逻辑的 index.tsx（dropdown/select/slider 等组件本体），
          // 改为精确列举各纯桶文件（spec 14.4 第二批口径修正）。
          'components/index.ts',
          'components/std/index.ts',
          'components/collab/index.ts',
          'components/remote-support/exports.ts',
          'components/layout/engine/index.ts',
          'components/layout/engine/worker/index.ts',
        ],
        reporter: ['text', 'html', 'json-summary'],
        reportsDirectory: 'coverage',
        // 本轮只出基线，暂不设阈值（spec 14.4）
      },
    },
  }),
)
