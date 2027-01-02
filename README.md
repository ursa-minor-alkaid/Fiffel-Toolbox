<h1 align="center">Fiffel</h1>

<p align="center">
  <img alt="Electron 33" src="https://img.shields.io/badge/Electron-33-47848f">
  <img alt="version 0.3.15" src="https://img.shields.io/badge/version-0.3.15-3fb950">
  <img alt="7 plugins" src="https://img.shields.io/badge/plugins-7-8957e5">
  <img alt="10 skins" src="https://img.shields.io/badge/skins-10-f59e0b">
  <a href="LICENSE"><img alt="License: MITNC-1.0" src="https://img.shields.io/badge/License-MITNC--1.0-red.svg"></a>
</p>

<p align="center">English | <a href="docs/README.zh-CN.md">简体中文</a> | <a href="docs/README.fr.md">Français</a></p>

A local-first personal desktop toolbox built with Electron, React and TypeScript. The shell provides the window and tray, the settings shell, the skin engine, the plugin host, storage and secrets, and data import/export. Tools and skins are self-contained plugin directories under `plugins/tools/<id>/` and `plugins/skins/<category>/<id>/` declared by `plugin.json`. The repository bundles seven tool plugins (Ledger, Prompts, API Vault, Integration Manager, HTML Hub, Voice Memo, Computer Status) and ten skin plugins (Plain, Terminal Green, Deep Space, GitHub Dark, Cyanotype Hermes, Paper, Liquid Glass, Pasture, Anti-Human, Windows 11). All data stays on the local machine with no cloud service involved.

<p align="center"><img src="docs/assets/fiffel-overview-en.svg" alt="Fiffel at a Glance: Shell, Seven Plugins and Ten Skins" width="960"></p>

Project rationale and maintenance notes (Chinese): [项目思想](docs/项目思想.md) · [开发指南](docs/开发指南.md) · [工具插件开发规范](docs/工具插件开发规范.md) · [皮肤插件开发指南](docs/皮肤插件开发指南.md) · [接口配置](docs/接口配置.md) · [决策记录](docs/决策记录.md) · [CHANGELOG](docs/CHANGELOG.md) · [ROADMAP](docs/ROADMAP.md)

## Components

### Plugins

| Plugin | Purpose | Entry point |
|---|---|---|
| Ledger (`ledger`) | Four-currency (CNY / EUR / USD / GBP) single-entry bookkeeping: account balances, two-level categories, tags, monthly / ISO-week / custom-range summaries, historical rate snapshots, a separate large-expense ledger, full backup and restore, and CSV / Markdown / XLSX export | `plugins/tools/ledger/main.ts` |
| Prompts (`prompt-vault`) | A central prompt library: title, emoji, tags, updated date, version and body, with search, drag-to-reorder, one-click copy, Markdown / JSON export, built-in Cherry Studio seed prompts and legacy migration | `plugins/tools/prompt-vault/main.ts` |
| API Vault (`api-vault`) | Stores API name, provider, base URL, model list and notes; API keys are encrypted with the OS `safeStorage` under a per-plugin namespace, with reveal / copy / masking and Markdown / JSON export | `plugins/tools/api-vault/main.ts` |
| Integration Manager (`inbox-manager`) | Two switchable panels always mounted, switching does not re-run searches: a workspace file tree that scans every drive except the system drive, excludes software and system-generated directories, shows directories and their three levels of subfolders as a collapsible tree, and exports checked directories as Markdown; and Inbox Manager, which finds every folder named inbox on the machine, preferring Everything's `es.exe` and falling back to directory scanning, and supports filtering, file and size statistics, preview, open, pin and notes, one-click export of the current list to a fixed directory as Markdown, and built-in exclusion rules that can be switched off, with excluded items and hit reasons viewable | `plugins/tools/inbox-manager/main.ts` |
| HTML Hub (`webapp`) | Registers local HTML files or directories and serves them over the custom `tbx://` protocol with an injected `localStorage` persistence shim; supports groups, drag-to-reorder, immersive preview, auto-reload on file changes, console logs and storage management | `plugins/tools/webapp/main.ts` |
| Voice Memo (`voice-memo`) | In-app microphone recording (up to 2 minutes per take, with a near-limit warning and a forced stop) sent to the DeepSeek speech recognition endpoint `POST https://api.deepseek.com/v1/tools/asr` (`multipart/form-data`, field `file`, Bearer auth, 16-bit PCM WAV or Ogg Opus only, at most 8 MiB and 120 seconds per request, non-streaming, no timestamps); recognized text is inserted at the cursor of the open memo; manages memos and folders with create, delete, rename, drag-to-reorder and move, manual editing with an external-change conflict prompt, selectable and migratable storage location, Markdown or zip export, and an API key entered in the plugin settings | `plugins/tools/voice-memo/main.ts` |
| Computer Status (`sys-monitor`) | A superset of Task Manager's Performance and Processes tabs: a left column of resource cards (CPU, memory, each disk, active network adapters, each GPU) with mini sparklines, and a right column with a 60-second chart, a statistics grid and top applications for the selected resource; three main-process samplers (static hardware, fast and slow tiers) cache for 60 seconds, 600 ms and 3000 ms; applications are aggregated case-insensitively by process name without `.exe`, and usage below 1% of a resource is merged into "Other (N processes)"; per-application network usage is not provided | `plugins/tools/sys-monitor/main.ts` |

Each tool plugin is a self-contained directory with `plugin.json` (the single source of manifest data), `main.ts` for main-process handlers and `view.tsx` for the renderer. The main-process code runs in an Electron `utilityProcess`; capabilities are requested over RPC and checked by the host against the permissions declared in `plugin.json`.

### Skins

| Skin | id | Style |
|---|---|---|
| Plain (default) | `plain` | Neutral gray, hairline dividers, system fonts |
| Terminal Green | `terminal` | CRT terminal, phosphor monochrome, no shadows |
| Deep Space | `cosmos` | Retro-futurism, cosmic punk, orbital index |
| GitHub Dark | `github-dark` | Primer tokens, dark canvas, blue accent and green primary buttons |
| Cyanotype Hermes | `cyanotype` | Muted Hermes blue and Oswald type, Prussian-blue botanical cyanotypes and organic photogram silhouettes |
| Paper | `paper` | Print reading, serif type, ink-rule dividers, flat paper |
| Liquid Glass | `liquid-glass` | macOS frosted glass: translucent sidebar and main pane over a near-white wallpaper with small drifting pastel patches, white content cards, misty rose accent |
| Pasture | `pasture` | Pixel pasture, meadow teal, dusk pink, illustrated backdrop |
| Anti-Human | `anti-human` | Warm sand paper, terracotta accent, serif headings, hairline rounded cards |
| Windows 11 | `windows-11` | WinUI 3 light theme resources: wallpaper-tinted Mica haze, translucent content layer, per-plugin tinted icon tiles, Segoe UI Variable, system accent blue, Fluent hover and press states |

Skins are plugins with `kind: "skin"`. Each sits in `plugins/skins/<category>/<id>/`, where `light`, `dark` and `style` match the light, dark and style groups on the settings Appearance page, with a `plugin.json` (including `windowBg` and `swatch` preview fields) and a `style.css` that defines the full theme variable contract. Adding or removing a skin directory and running the build updates the skin list and the first-paint background.

## How It Works

- **Shell**: frameless window, custom title bar, single-instance lock, tray (show, restart, quit), launch at login, configurable close action (minimize to tray by default), restoring the last opened tool on launch, sidebar context menu (hide this tool, manage in settings, pin to top or unpin, with a menu backdrop that does not dim the page), draggable sidebar width from 180 to 360 px with double-click reset and a fixed 56 px collapsed width, a pin button at the left of the title-bar window controls to toggle always-on-top, a title-bar new-version badge that jumps to the About section when an update is available, and a one-time migration from the legacy `toolbox` user-data directory. Main-process console output is also written to `userData/logs/main.log`, rotating to `main.1.log` above 2 MB with up to 3 historical files.
- **Plugin host**: the main process scans `plugin.json` from built-in `out/plugins` and user plugins in `userData/plugins` (user directories take precedence), then loads each enabled tool plugin in its own `utilityProcess`. Plugins can be enabled, disabled, reloaded and, for user plugins, uninstalled from the settings page; failed plugins report their status in memory without altering saved settings.
- **Plugin SDK and isolation**: plugins import only from `@fiffel/sdk/main`, `@fiffel/sdk/renderer`, `@fiffel/sdk/theme` and `@fiffel/sdk/paths`. The renderer maps these modules and React through an import map to `fiffel-plugin://__sdk__/*`, so the shell and all plugins share one React and SDK instance. Plugin styles are scoped at build time to `[data-plugin='<id>']` and may only use the shared theme variables and classes.
- **Skins**: skin plugins declare `kind: "skin"`, keep `[data-skin='<id>']` selectors, and must define every variable in `THEME_VARS` and `SKIN_REQUIRED_VARS` inside the skin root block (`[data-skin='<id>']` or `html[data-skin='<id>']`). The first-paint skin bootstrap is generated by `scripts/build-skin-boot.mjs` from plugin manifests.
- **Local storage**: plugin data lives in `userData/plugin-data/<id>/`; key-value storage uses serialized, atomic JSON writes and corrupt files are backed up before reads and writes stop. Legacy data is copied during `lifecycle.onActivate` without deleting originals and marked with `.legacy-migrated`. Secret values are encrypted with the OS `safeStorage` under the `enc:v1:<id>:` namespace.
- **Settings**: the page-based settings view replaces the main area and covers General (launch at login, close action, language dropdown in Simplified Chinese, Traditional Chinese, English and French, restart app), Appearance (skin, reduced motion, sidebar launch state, density, font size in small, medium and large), Plugins (tool plugins with enable, disable, reload, uninstall user plugins, a show-in-sidebar toggle and plugin-provided settings panels, plus skin plugins grouped by light, dark and style), Data (data directory, storage usage, and global import/export with per-plugin toggles and automatic backup before overwrite), Diagnostics (memory usage with a share bar and percentage, hardware acceleration with a restart-required marker, and a log directory button) and About (versions, runtimes, license, auto update check, update proxy mode and proxy address, and check, download and install updates). The settings navigation includes a search box with a static index that switches to the matching section, scrolls, highlights for 1.5 seconds and focuses the row; settings that require a restart show a top banner with a one-click restart and an inline marker, sharing a restart confirmation dialog. The language switch takes effect immediately and rebuilds the tray menu; plugin names and descriptions follow the host language when the manifest provides `i18n` translations, while plugin-internal text stays in Simplified Chinese.

## Layout

```text
Fiffel/
├── package.json
├── electron.vite.config.ts
├── tsconfig.json
├── AGENTS.md                 # collaboration constraints
├── LICENSE
├── launch-fiffel.vbs         # Windows quick launcher
├── bin/
│   └── es.exe                # bundled Everything command-line tool for the Inbox Manager panel
├── examples/
│   └── local-storage-demo.html
├── plugins/
│   ├── tools/                # tool plugins
│   │   ├── _template/        # minimal plugin template, skipped by build, check and load
│   │   ├── api-vault/        # API Vault
│   │   ├── inbox-manager/    # Integration Manager
│   │   ├── ledger/           # Ledger
│   │   ├── prompt-vault/     # Prompts
│   │   ├── sys-monitor/      # Computer Status
│   │   ├── voice-memo/       # Voice Memo
│   │   └── webapp/           # HTML Hub
│   └── skins/                # skin plugins
│       ├── light/            # light skins
│       │   ├── liquid-glass/ # skin plugin
│       │   ├── plain/        # default skin plugin
│       │   └── windows-11/   # skin plugin
│       ├── dark/             # dark skins
│       │   ├── cosmos/       # skin plugin
│       │   ├── github-dark/  # skin plugin
│       │   └── terminal/     # skin plugin
│       └── style/            # style skins
│           ├── anti-human/   # skin plugin
│           ├── cyanotype/    # skin plugin
│           ├── paper/        # skin plugin
│           └── pasture/      # skin plugin
├── scripts/
│   ├── build-plugins.mjs     # per-plugin build into out/plugins
│   ├── build-sdk-modules.mjs # shared React and SDK modules into out/sdk
│   ├── build-skin-boot.mjs   # first-paint skin bootstrap
│   ├── check-plugins.mjs     # plugin consistency checks (rules 1-15)
│   ├── postcss-plugin-scope.mjs
│   ├── vite-plugin-csp.mjs
│   └── vite-plugin-forbid-node.mjs
├── src/
│   ├── main/                 # main process, plugin host, process and protocol, settings, secrets, store
│   ├── preload/              # contextBridge exposing window.fiffel
│   ├── renderer/             # shell, skins, settings
│   │   └── src/settings/     # page-based settings
│   ├── sdk/                  # @fiffel/sdk/main|renderer|theme|paths
│   ├── shared/               # shared types and plugin RPC contract
│   └── plugin-bootstrap.ts   # utilityProcess entry shim
├── docs/                     # translations, changelog, roadmap, guides, figures
│   ├── README.zh-CN.md
│   ├── README.fr.md
│   ├── CHANGELOG.md
│   ├── ROADMAP.md
│   ├── 项目思想.md
│   ├── 开发指南.md
│   ├── 接口配置.md
│   ├── 决策记录.md
│   ├── 工具插件开发规范.md
│   ├── 皮肤插件开发指南.md
│   ├── 设计/                 # historical design docs for Ledger and Integration Manager
│   └── assets/               # README figures
├── README.md
└── .gitignore
```

`out/` (build output), `dist/`, `node_modules/`, `local/`, `.tmp/` and `scripts/build-exe.mjs` are ignored by Git.

## Usage

- Requirements: Windows 10 or later, Node.js 18+ and npm.
- Install dependencies: `npm install`
- Development mode: `npm run dev`; it builds plugins, SDK modules and the skin bootstrap before starting the app.
- Build: `npm run build`, output in `out/` (`out/plugins/<id>/` for plugins and skins, `out/sdk/` for shared modules).
- Plugin consistency check: `node scripts/check-plugins.mjs` (add `--strict` to exit with code 1 on errors).
- Type check: `npm run typecheck`
- Plugin template: copy `plugins/tools/_template/` to `plugins/tools/<new-id>/`, update `plugin.json` and the plugin id in `view.tsx`; directories starting with `_` inside each category directory are skipped by the build, checks and loader.
- Windows quick launch: double-click `launch-fiffel.vbs`; it builds first and then starts the app without a console window.
- Packaging: run the local script `node scripts/build-exe.mjs` (neither the script nor its output is committed), producing `dist/Fiffel-<version>/Fiffel.exe` and `dist/Fiffel-<version>-win-x64.zip`.
- User data directory: `%APPDATA%/Fiffel`; plugin data is under `plugin-data/<id>/`, user plugins are placed in `plugins/<id>/`, and usage can be inspected and opened from Settings under Data.

## Dependencies

- Runtime: Electron 33.3.1, electron-vite 2.3.0, Vite 5.4.11, React 18.3.1, TypeScript 5.7.2
- UI: lucide-react 1.66.0, react-dom 18.3.1
- Export: xlsx 0.18.5 (devDependency, bundled into plugin outputs at build time)
- Ledger: exchange rates from `frankfurter.app` (optional; rates can be entered manually offline)
- Integration Manager: optional Everything `es.exe` for the Inbox Manager panel only (prefers the bundled `bin/es.exe`, then PATH and common install paths; falls back to directory scanning when missing); the workspace file tree reads directories directly and does not depend on Everything
- API Vault: relies on Electron `safeStorage` (DPAPI on Windows)
- HTML Hub: no extra dependencies; uses an Electron custom protocol
- Voice Memo: transcription uses the DeepSeek speech recognition endpoint `https://api.deepseek.com/v1/tools/asr`; the API key relies on Electron `safeStorage`
- Computer Status: hardware and process sampling uses the `systeminformation` npm package (`^6.8.1`, a runtime dependency inlined into the plugin's `main.cjs` at build time, about 1 MB; `node_modules` is not shipped); GPU data comes from `nvidia-smi` when available and falls back to `systeminformation`; the slow tier runs one PowerShell script, and Wi-Fi connection details come from `netsh wlan show interfaces`

## License

This repository is licensed under [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE). It is a source-available license derived from MIT: it grants MIT-style permissions to everyone except Anthropic, PBC and the excluded parties defined in `LICENSE`. See [LICENSE](LICENSE) for the full text.
