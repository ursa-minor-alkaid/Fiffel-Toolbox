# Inbox Manager — 项目规划（方案 A：Python GUI + Everything es.exe）

> 目标：统一管理电脑上所有名为 "inbox" 的文件夹，用一个 GUI 统一查看、排序、打开。
> 核心思路：搜索交给 Everything（毫秒级，读 MFT + USN 日志），Python 只负责调用 `es.exe` 拿结果 + GUI 展示 + 统计信息补充。

---

## 1. 需求定义

### 1.1 核心需求（MVP）
- 一键搜索全盘所有名为 "inbox" 的文件夹（大小写不敏感）
- 列表展示：路径、所在盘、最后修改时间
- 双击在文件管理器中打开该文件夹
- 手动刷新

### 1.2 增强需求（v1.x）
- 每个 inbox 的文件数量、总大小（Python 侧按需计算）
- 点击展开预览文件夹内容（前 N 个文件）
- 排序 / 过滤（按盘符、按修改时间、按路径关键字）
- 备注/标记功能（给某个 inbox 加标签，持久化到本地）
- 打开方式扩展：复制路径、终端打开、VS Code 打开

### 1.3 非目标（暂不做）
- 文件内容搜索
- 跨网络驱动器搜索
- 文件夹内容的增删改（第一版只读，避免误操作）

---

## 2. 前置条件

| 依赖 | 说明 |
|---|---|
| Everything（voidtools） | 需安装并运行（后台服务），索引 NTFS 盘 |
| `es.exe` | Everything 官方命令行工具，需单独下载，放到 PATH 或项目目录 |
| Python 3.11+ | 建议 3.11 及以上 |
| PyQt6（或 tkinter） | GUI 框架，推荐 PyQt6 |

**注意点：**
- Everything 只能索引 **NTFS** 卷；exFAT/FAT32/网络盘不在其索引内 → 需要降级方案（见 §6.3）
- `es.exe` 依赖 Everything 服务正在运行；未运行时要给出明确错误提示
- Everything 安装时建议勾选 "Everything Service"（以 SYSTEM 权限运行，索引更完整）

---

## 3. es.exe 调用设计

### 3.1 搜索命令

```bash
# 查找名称恰好为 inbox 的文件夹（wfn = whole file name，全名匹配）
es.exe folder: wfn:inbox

# 如果想匹配名字里包含 inbox 的文件夹（更宽松）
es.exe folder: inbox
```

- `folder:` 限定只返回目录
- `wfn:` 全文件名匹配，避免把 "inbox_backup"、"old-inbox" 也匹配进来（是否使用可在 GUI 里做成开关）
- 匹配默认大小写不敏感，符合需求

### 3.2 输出解析

`es.exe` 每行输出一个完整路径，直接用换行分割即可：

```python
import subprocess

def find_inbox_folders(exact: bool = True) -> list[str]:
    query = ["folder:", "wfn:inbox"] if exact else ["folder:", "inbox"]
    result = subprocess.run(
        ["es.exe", *query],
        capture_output=True, text=True, encoding="utf-8",
        creationflags=subprocess.CREATE_NO_WINDOW,  # 不弹黑窗
    )
    if result.returncode != 0:
        raise EverythingError(result.stderr.strip())
    return [line for line in result.stdout.splitlines() if line.strip()]
```

（注：具体列输出参数如 `-csv`、排序参数等，以本机 `es.exe -help` 实际输出为准，开发第一步先跑一遍确认。）

### 3.3 统计信息补充（Python 侧）

es.exe 返回的是路径列表；**文件数 / 总大小**需要 Python 自己算。因为只对少量 inbox 文件夹做，量很小，用 `os.scandir` 遍历即可，几百毫秒以内：

```python
def folder_stats(path: str) -> tuple[int, int]:
    """返回 (文件数, 总字节数)"""
    count, total = 0, 0
    for entry in scantree(path):   # os.walk 或递归 scandir
        count += 1
        total += entry_size(entry)
    return count, total
```

**性能策略：** 不要在拿到列表后立刻统计所有文件夹——改为**惰性加载**：列表先显示路径和修改时间，大小/文件数列显示 "…"，后台线程逐个补算，算好一行更新一行。

---

## 4. 架构与项目结构

```
inbox_management/
├── PLAN.md                  # 本文档
├── main.py                  # 入口：启动 GUI
├── requirements.txt         # PyQt6
├── config.json              # 用户配置（es.exe 路径、匹配模式、备注数据）
├── core/
│   ├── __init__.py
│   ├── everything_client.py # es.exe 调用、错误封装、可用性检测
│   ├── stats.py             # 文件夹大小/数量统计（带线程池）
│   ├── fallback_scanner.py  # 非 NTFS 盘的 scandir 降级扫描
│   └── models.py            # InboxFolder dataclass
└── gui/
    ├── __init__.py
    ├── main_window.py       # 主窗口：表格 + 工具栏 + 状态栏
    ├── preview_panel.py     # 右侧/下方预览面板
    └── workers.py           # QThread 后台任务封装
```

### 4.1 数据模型

```python
@dataclass
class InboxFolder:
    path: str                # 完整路径
    drive: str               # 盘符，如 "D:"
    modified: datetime       # 最后修改时间
    file_count: int | None   # None = 未统计
    total_size: int | None
    note: str = ""           # 用户备注
    pinned: bool = False     # 是否置顶
```

### 4.2 模块职责

| 模块 | 职责 |
|---|---|
| `everything_client.py` | 检测 es.exe / Everything 服务是否可用；执行搜索；抛出自定义异常 |
| `stats.py` | 对单个文件夹做统计；提供线程池批量统计，逐条回调结果 |
| `fallback_scanner.py` | 对非 NTFS 卷用 os.scandir 递归找 inbox（慢，仅降级用） |
| `main_window.py` | QTableWidget/QTableView 展示，工具栏（刷新、匹配模式切换、过滤框），右键菜单 |
| `workers.py` | 把搜索、统计包装成 QThread，避免 UI 卡顿 |

---

## 5. GUI 设计

```
┌──────────────────────────────────────────────────────────┐
│ [↻ 刷新] [☑ 精确匹配]  过滤: [______]        [设置]      │
├──────────────────────────────────────────────────────────┤
│ 路径                  │ 盘 │ 修改时间   │ 文件数 │ 大小  │
│ D:\Projects\a\inbox   │ D: │ 2026-09-30 │  142  │ 1.2G │
│ D:\Downloads\inbox    │ D: │ 2026-10-05 │   12  │  36M │
│ C:\Users\x\Documents\…│ C: │ 2026-08-11 │  ...  │  ... │
├──────────────────────────────────────────────────────────┤
│ 预览: D:\Projects\a\inbox                                │
│  ├ report.pdf        2.1 MB   2026-09-28                │
│  ├ notes.txt         4.3 KB   2026-09-30                │
│  └ ... (共 142 项)                                       │
├──────────────────────────────────────────────────────────┤
│ 状态栏: 找到 7 个 inbox 文件夹 · 索引来源: Everything ✓  │
└──────────────────────────────────────────────────────────┘
```

**交互细节：**
- 双击行 → `os.startfile(path)` 在资源管理器打开
- 右键菜单：打开 / 复制路径 / 在终端打开 / 在 VS Code 打开 / 添加备注 / 置顶
- 过滤框：对当前结果做内存内子串过滤（不重新搜索）
- 列头点击排序
- 修改时间取自 `os.stat`（es.exe 只给了路径）

---

## 6. 异常与边界处理

### 6.1 es.exe 不可用
- 启动时检测：`shutil.which("es.exe")` 或读 `config.json` 里配置的路径
- 找不到 → 弹窗引导：「未找到 es.exe，请下载 Everything 命令行工具」，并提供「手动指定路径」按钮
- 服务未运行（es.exe 返回错误码非 0）→ 提示「请确认 Everything 正在运行」，可尝试自动执行 `Everything.exe -startup`

### 6.2 权限不足
- 某些受保护目录统计大小时抛 `PermissionError` → 该文件夹大小显示 "N/A"，不中断整体流程

### 6.3 非 NTFS 卷降级
- 通过 `GetVolumeInformation`（或 `fsutil fsinfo volumeinfo X:`）检测每个盘的文件系统
- 非 NTFS 盘 → 状态栏提示 "E: 为非 NTFS 卷，已使用慢速扫描"，走 `fallback_scanner.py`
- 降级扫描放后台线程，结果增量追加到列表

### 6.4 符号链接 / 循环
- 统计时 `follow_symlinks=False`，避免死循环

---

## 7. 配置与持久化

`config.json`：

```json
{
  "es_path": "es.exe",
  "exact_match": true,
  "include_non_ntfs": true,
  "preview_limit": 50,
  "notes": {
    "D:\\Projects\\a\\inbox": "工作项目的收集箱",
    "D:\\Downloads\\inbox": ""
  },
  "pinned": ["D:\\Projects\\a\\inbox"]
}
```

- 备注和置顶信息以路径为 key 保存，程序退出或修改时写回
- 首次运行无配置文件 → 用默认值生成

---

## 8. 开发里程碑

| 阶段 | 内容 | 验收标准 |
|---|---|---|
| **M0 验证**（0.5 天） | 装好 Everything + es.exe；命令行手动跑 `es.exe folder: wfn:inbox`；写一个 20 行 Python 脚本调用并打印结果 | 脚本能输出全部 inbox 路径 |
| **M1 MVP**（1~2 天） | everything_client + 基础 GUI：搜索、列表、双击打开、刷新、错误提示 | 可用，不卡 UI |
| **M2 统计**（1 天） | 惰性统计文件数/大小，后台线程逐行更新；权限异常处理 | 大小列逐步填充 |
| **M3 预览+交互**（1 天） | 预览面板、右键菜单、过滤、排序 | 交互完整 |
| **M4 打磨**（1 天） | 备注/置顶持久化、非 NTFS 降级、设置页、PyInstaller 打包成单 exe | 打包后可脱离 Python 运行 |

**打包命令（参考）：**
```bash
pyinstaller --noconsole --onefile --name InboxManager main.py
```
注意：exe 里不含 es.exe，需用户自行安装 Everything（在 README 写清楚），或把 es.exe 与打包产物放一起。

---

## 9. 风险与备选

| 风险 | 应对 |
|---|---|
| es.exe 输出格式/参数版本差异 | M0 阶段先用 `es.exe -help` 确认，把参数集中在 everything_client 一处 |
| 用户没装 Everything | 启动检测 + 明确引导；保留纯 Python 降级扫描作为兜底 |
| 文件夹数量极多导致统计慢 | 惰性加载 + 线程池（4~8 线程），UI 始终先出路径列表 |
| 将来想脱离 Everything | core 层接口抽象（`SearchProvider` 协议），可插拔替换为 scandir-rs 或自解析 MFT |
