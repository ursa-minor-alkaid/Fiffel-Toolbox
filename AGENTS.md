# AGENTS.md

本文件是仓库级协作约束，适用于所有 AI 代理、自动化流程与协作者。仓库结构、插件骨架、同步清单与发版步骤见 [docs/开发指南.md](docs/开发指南.md)。

## 项目约束

- 任何开发不得改动现有功能。
- 若出现功能或代码冲突，必须向用户汇报后再处理。

## Git 约束

- 没有用户的明确要求，禁止自行执行任何 Git 提交（`git commit`）或推送（`git push`）操作。
- 该约束适用于所有 AI 代理、自动化流程及协作者。
- 用户明确要求提交或推送时，先查看当前分支与工作区状态；不要新开分支，直接在当前分支提交并推送。
- 只暂存本次任务涉及的文件，不使用 `git add .` 或 `git add -A`；不夹带无关的本地改动。
- 执行 `git commit` 前，先清除或改写环境变量 `GIT_COMMITTER_NAME` 与 `GIT_COMMITTER_EMAIL`（避免工具注入的代理身份），保证 committer 与 author 一致。
- 提交后核对 committer；已推送的提交记录了错误身份时，在用户明确确认后重写该提交，并以 `--force-with-lease` 推送。
- 不绕过钩子，不对 `main` / `master` 强推。
- `local/`、`.tmp/`、`.zcode/`、`.workbuddy/`、`dist/`、`out/` 与日志文件保持忽略，不纳入提交。

## 改动后的同步

- 改 `package.json` 的 `version` 时，同步三份 README 的版本徽章（`alt` 与 `src` 各一处）与 `docs/CHANGELOG.md` 的版本段，并更新 `docs/ROADMAP.md` 的当前版本。
- 增删插件、皮肤、设置项或仓库级文档时，按 [docs/开发指南.md](docs/开发指南.md) 第 7 节同步三份 README、`docs/接口配置.md`、总览 SVG 与 CHANGELOG。
- 发版前核对版本号、三份 README 的版本徽章、CHANGELOG 首段、ROADMAP 与引用路径，并运行 `npm run typecheck` 与 `npm run build`。

## 禁止事项

- 不写入任何 AI 生成标识，包括水印、字样，以及文档属性、图片 EXIF / XMP、PDF 元数据中的来源字段。
- 不把密钥、token、明文 API Key 与 `.env` 写入仓库；文档与示例只写键位名或环境变量名。
- 文档、提示词与示例不写本机绝对路径与个人目录。
- 不提交 `local/`、`.tmp/`、`.zcode/`、`.workbuddy/`、`scripts/build-exe.mjs`、`dist/`、`out/`、`node_modules/` 与 `*.log`；打包脚本与产物只留在本地。
- 中间产物、测试与临时文件放 `.tmp/` 或 `local/`。

## 写作约束

- 新增或修改的文档、提示词与示例：禁用「一句话总结」「先说结论」「不是……而是」一类句式，减少第二人称，非必要不用比喻与破折号，非引用内容不用 `>` 引用块。
- 三份 README（`README.md`、`docs/README.zh-CN.md`、`docs/README.fr.md`）结构保持同步，任一处改动后其余两处跟随。
