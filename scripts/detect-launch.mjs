/**
 * start.cmd 的启动源探测：读取当前源码版本、dist 下各打包产物版本与时间，输出 key=value 行。
 * 用法：node scripts/detect-launch.mjs [--root <仓库根>]
 * 输出：
 *   DIST_DIR_NAME=<dist 下的目录名，没有可用打包版时为空>
 *   DIST_EXISTS=0|1
 *   OUT_EXISTS=0|1
 *   PKG_VERSION=<package.json 的 version>
 *   DIST_VERSION=<所选打包版的 ProductVersion，取不到时为空>
 *   VERSION_MATCH=0|1
 *   TIME_FRESH=0|1（打包 exe 不早于 out/main/index.js 时为 1）
 * 退出码始终为 0；读取失败时输出空值，由 start.cmd 回落。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootArgIndex = process.argv.indexOf('--root')
const root =
  rootArgIndex >= 0 && process.argv[rootArgIndex + 1]
    ? path.resolve(process.argv[rootArgIndex + 1])
    : path.resolve(__dirname, '..')

/** 去掉末尾的 .0，便于比较 0.3 与 0.3.0 */
function normalize(value) {
  let text = String(value ?? '').trim()
  while (/^(.+)\.0+$/.test(text)) text = text.replace(/^(.+)\.0+$/, '$1')
  return text
}

function readPkgVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'))
    return typeof pkg.version === 'string' ? pkg.version.trim() : ''
  } catch {
    return ''
  }
}

/** 读取 exe 的 ProductVersion / FileVersion（rcedit 写入的版本戳） */
function readExeVersion(exePath) {
  try {
    const out = execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `$v=([string](Get-Item -LiteralPath $env:FIFFEL_EXE).VersionInfo.ProductVersion).Trim(); if(-not $v){ $v=([string](Get-Item -LiteralPath $env:FIFFEL_EXE).VersionInfo.FileVersion).Trim() }; Write-Output $v`,
        ],
      {
        env: { ...process.env, FIFFEL_EXE: exePath },
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    )
    return String(out ?? '').trim()
  } catch {
    return ''
  }
}

function scanDist() {
  const distDir = path.join(root, 'dist')
  if (!fs.existsSync(distDir)) return []
  const candidates = []
  for (const entry of fs.readdirSync(distDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = path.join(distDir, entry.name)
    const exe = path.join(dir, 'Fiffel.exe')
    if (!fs.existsSync(exe)) continue
    if (!fs.existsSync(path.join(dir, 'resources', 'app'))) continue
    try {
      const stat = fs.statSync(exe)
      candidates.push({
        dirName: entry.name,
        exe,
        version: readExeVersion(exe),
        mtimeMs: stat.mtimeMs,
      })
    } catch {
      // 忽略无法读取的目录
    }
  }
  return candidates
}

function main() {
  const pkgVersion = readPkgVersion()
  const outMain = path.join(root, 'out', 'main', 'index.js')
  const outExists = fs.existsSync(outMain)
  const outMtime = outExists ? fs.statSync(outMain).mtimeMs : 0

  const candidates = scanDist()
  const wanted = normalize(pkgVersion)
  const matched = wanted
    ? candidates
        .filter((item) => normalize(item.version) === wanted)
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
    : []
  const pick = matched[0] ?? candidates.sort((a, b) => b.mtimeMs - a.mtimeMs)[0] ?? null

  const distVersion = pick ? pick.version : ''
  const versionMatch = pick && normalize(distVersion) === wanted && wanted ? '1' : '0'
  const timeFresh = pick && outExists ? (pick.mtimeMs >= outMtime ? '1' : '0') : '1'

  const lines = [
    `DIST_DIR_NAME=${pick ? pick.dirName : ''}`,
    `DIST_EXISTS=${pick ? '1' : '0'}`,
    `OUT_EXISTS=${outExists ? '1' : '0'}`,
    `PKG_VERSION=${pkgVersion}`,
    `DIST_VERSION=${distVersion}`,
    `VERSION_MATCH=${versionMatch}`,
    `TIME_FRESH=${timeFresh}`,
  ]
  process.stdout.write(lines.join('\n') + '\n')
}

try {
  main()
} catch {
  // 读取失败时输出空值，交给 start.cmd 回落逻辑
  process.stdout.write(
    ['DIST_DIR_NAME=', 'DIST_EXISTS=0', 'OUT_EXISTS=0', 'PKG_VERSION=', 'DIST_VERSION=', 'VERSION_MATCH=0', 'TIME_FRESH=1'].join('\n') + '\n'
  )
}
