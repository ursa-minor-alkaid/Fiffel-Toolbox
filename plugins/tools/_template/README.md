# 插件模板

最小插件骨架，包含 `plugin.json`、`main.ts`、`view.tsx` 与 `style.css` 四个文件。视图通过 `@fiffel/sdk/renderer` 的 `usePlugin` 调用主进程的只读处理器 `ping` 与 `info`。

## 复制为新插件

1. 把本目录整体复制为 `plugins/tools/<新 id>`，目录名与 `plugin.json` 的 `id` 必须一致，且匹配 `^[a-z0-9][a-z0-9-]*$`（只允许小写字母、数字与连字符，首字符为字母或数字）。
2. 修改 `plugin.json`：把 `id` 从占位值 `template-demo` 改为新的 id，按需调整 `name`、`description`、`version`、`icon`、`permissions`。
3. 同步修改 `view.tsx` 中 `usePlugin('template-demo')` 的插件 id。
4. 同步修改 `style.css` 中的类名前缀 `template-demo-` 为 `<新 id>-`（或 `plugin-<新 id>`），避免与其他插件冲突。
5. 按 [docs/开发指南.md](../../../docs/开发指南.md) 的流程同步相关文档。

## 说明

- `_template` 以下划线开头，不满足插件 id 字符集，无法作为插件加载；实际使用前必须复制为新 id 目录。
- 构建脚本、校验脚本与运行时加载器都会跳过下划线开头的目录，本目录不参与构建、校验与加载。
- `main.ts` 的清单必须通过 `defineManifest` 读取 `./plugin.json`，不要在代码里内联 id。
- 样式只允许引用 `src/sdk/theme.ts` 中的主题契约变量与框架共享类名，不得写死颜色、不得使用 `!important`、不得出现 `html` / `body` 选择器与 `[data-skin]`。
- 代码中不得引入 `node:*` 或 `electron`，也不得反向引用 `src/` 内部模块。
