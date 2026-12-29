/**
 * 插件与框架边界的 lint 约束。
 * 阶段 1 起禁止插件反向引用框架内部模块；阶段 3 起禁止插件直引 Node 与 Electron。
 */
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

export default [
  {
    ignores: ['out/**', 'dist/**', 'node_modules/**', '.tmp/**', 'local/**', 'scripts/**']
  },
  {
    files: ['plugins/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser
    },
    linterOptions: {
      // 插件源码里保留着历史 disable 注释，这里不因规则关闭而报「未使用的禁用指令」
      reportUnusedDisableDirectives: 'off'
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'react-hooks': reactHooks
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/src/**', '../src/**', '../../src/**', '../../../src/**'],
              message: '插件只能从 @fiffel/sdk/main 或 @fiffel/sdk/renderer 导入'
            }
          ]
        }
      ],
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', 'electron'],
              message: '插件主进程代码应通过 PluginContext 使用能力，不要直接引入 Node 或 Electron'
            }
          ]
        }
      ],
      // 规则本身保留注册（插件里有对应的 disable 注释），本阶段不启用检查
      'react-hooks/exhaustive-deps': 'off'
    }
  }
]
