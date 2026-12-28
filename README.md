<h1 align="center">Fiffel</h1>

<p align="center">
  <img alt="Electron 33" src="https://img.shields.io/badge/Electron-33-47848f">
  <img alt="version 0.2.0" src="https://img.shields.io/badge/version-0.2.0-3fb950">
  <img alt="5 plugins" src="https://img.shields.io/badge/plugins-5-8957e5">
  <img alt="7 skins" src="https://img.shields.io/badge/skins-7-f59e0b">
  <a href="LICENSE"><img alt="License: MITNC-1.0" src="https://img.shields.io/badge/License-MITNC--1.0-red.svg"></a>
</p>

<p align="center">English | <a href="docs/README.zh-CN.md">简体中文</a> | <a href="docs/README.fr.md">Français</a></p>

A local-first personal desktop toolbox built with Electron, React and TypeScript. The shell provides seven skins, a page-based settings view, tray and launch-at-login support, and bundles five plugins: Ledger, Prompts, API Vault, Inbox Manager and HTML Hub. All data stays on the local machine with no cloud service involved.

<p align="center"><img src="docs/assets/fiffel-overview-en.svg" alt="Fiffel at a Glance: Shell, Five Plugins and Seven Skins" width="960"></p>

Project rationale and maintenance notes (Chinese): [项目思想](docs/项目思想.md) · [开发指南](docs/开发指南.md) · [接口配置](docs/接口配置.md) · [决策记录](docs/决策记录.md) · [CHANGELOG](docs/CHANGELOG.md) · [ROADMAP](docs/ROADMAP.md)

## Components

### Plugins

| Plugin | Purpose | Entry point |
|---|---|---|
| Ledger (`ledger`) | Four-currency (CNY / EUR / USD / GBP) single-entry bookkeeping: account balances, two-level categories, tags, monthly / ISO-week / custom-range summaries, historical rate snapshots, a separate large-expense ledger, full backup and restore, and CSV / Markdown / XLSX export | `plugins/ledger/main.ts` |
| Prompts (`prompt-vault`) | A central prompt library: title, emoji, tags, updated date, version and body, with search, drag-to-reorder, one-click copy, Markdown / JSON export, built-in Cherry Studio seed prompts and legacy migration | `plugins/prompt-vault/main.ts` |
| API Vault (`api-vault`) | Stores API name, provider, base URL, model list and notes; API keys are encrypted with the OS `safeStorage`, with reveal / copy / masking and Markdown / JSON export | `plugins/api-vault/main.ts` |
| Inbox Manager (`inbox-manager`) | Finds every folder named inbox on the machine, preferring Everything's `es.exe` and falling back to directory scanning; supports filtering, file and size statistics, preview, open, pin and notes; exports the current list in one click to a fixed directory as Markdown, and hides system, dependency, cache and temporary paths via built-in exclusion rules that can be switched off, with excluded items and hit reasons viewable | `plugins/inbox-manager/main.ts` |
| HTML Hub (`webapp`) | Registers local HTML files or directories and serves them over the custom `tbx://` protocol with an injected `localStorage` persistence shim; supports groups, drag-to-reorder, immersive preview, auto-reload on file changes, console logs and storage management | `plugins/webapp/main.ts` |

### Skins

| Skin | id | Style |
|---|---|---|
| Plain (default) | `plain` | Neutral gray, hairline dividers, system fonts |
| Terminal Green | `terminal` | CRT terminal, phosphor monochrome, no shadows |
| Deep Space | `cosmos` | Retro-futurism, cosmic punk, orbital index |
| Frost | `frost` | Cobalt cold light, hairline grid, corner stars |
| Paper | `paper` | Print reading, serif type, ink-rule dividers, flat paper |
| Whirl White | `whirl` | Gray-white experiment, character motion, frosted glass |
| Pasture | `pasture` | Pixel pasture, meadow teal, dusk pink, illustrated backdrop |

## How It Works

- **Shell**: frameless window, custom title bar, single-instance lock, tray (show, restart, quit), launch at login, configurable close action (minimize to tray by default), and a one-time migration from the legacy `toolbox` user-data directory.
- **Plugin host**: the main process discovers `plugins/*/main.ts`, while the renderer loads `plugins/*/view.tsx`; plugins reach namespaced JSON storage, OS encryption, external commands, file dialogs and path opening through `PluginContext`; each plugin view is isolated by an ErrorBoundary.
- **Local storage**: plugin data lives in `data/*.json` under the user-data directory with serialized, atomic writes; corrupt files are backed up before reads and writes stop; API keys use the OS `safeStorage` and saving is refused when encryption is unavailable.
- **Settings**: the page-based settings view replaces the main area and covers Appearance (skin, density, reduced motion, sidebar launch state), General (launch at login, close action, restart app), Tools (plugin visibility and order reset), Data (data directory, storage usage, and global import/export of plugin data with per-plugin toggles and automatic backup before overwrite) and About (versions, runtimes, license).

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
│   └── es.exe                # bundled Everything command-line tool for Inbox Manager
├── examples/
│   └── local-storage-demo.html
├── plugins/
│   ├── api-vault/            # API Vault
│   ├── inbox-manager/        # Inbox Manager
│   ├── ledger/               # Ledger
│   ├── prompt-vault/         # Prompts
│   └── webapp/               # HTML Hub
├── src/
│   ├── main/                 # main process, plugin host, app settings, secrets, store
│   ├── preload/              # contextBridge exposing window.fiffel
│   ├── renderer/             # shell, skins, settings
│   │   ├── src/skins/        # seven skin stylesheets and motion components
│   │   └── src/settings/     # page-based settings
│   └── shared/               # shared types for main process and plugins
├── docs/                     # translations, changelog, roadmap, guides, figures
│   ├── README.zh-CN.md
│   ├── README.fr.md
│   ├── CHANGELOG.md
│   ├── ROADMAP.md
│   ├── 项目思想.md
│   ├── 开发指南.md
│   ├── 接口配置.md
│   ├── 决策记录.md
│   ├── 设计/                 # historical design docs for Ledger and Inbox Manager
│   └── assets/               # README figures
├── README.md
└── .gitignore
```

## Usage

- Requirements: Windows 10 or later, Node.js 18+ and npm.
- Install dependencies: `npm install`
- Development mode: `npm run dev`
- Build: `npm run build`, output in `out/`
- Type check: `npm run typecheck`
- Windows quick launch: double-click `launch-fiffel.vbs`; it builds first and then starts the app without a console window.
- Packaging: run the local script `node scripts/build-exe.mjs` (neither the script nor its output is committed), producing `dist/Fiffel/Fiffel.exe` and `dist/Fiffel-0.2.0-win-x64.zip`.
- User data directory: `%APPDATA%/Fiffel`; inspect usage and open it from Settings under Data.

## Dependencies

- Runtime: Electron 33.3.1, electron-vite 2.3.0, Vite 5.4.11, React 18.3.1, TypeScript 5.7.2
- UI and export: lucide-react 1.66.0, xlsx 0.18.5
- Ledger: exchange rates from `frankfurter.app` (optional; rates can be entered manually offline)
- Inbox Manager: optional Everything `es.exe` (prefers the bundled `bin/es.exe`, then PATH and common install paths; falls back to directory scanning when missing)
- API Vault: relies on Electron `safeStorage` (DPAPI on Windows)
- HTML Hub: no extra dependencies; uses an Electron custom protocol

## License

This repository is licensed under [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE). It is a source-available license derived from MIT: it grants MIT-style permissions to everyone except Anthropic, PBC and the excluded parties defined in `LICENSE`. See [LICENSE](LICENSE) for the full text.
