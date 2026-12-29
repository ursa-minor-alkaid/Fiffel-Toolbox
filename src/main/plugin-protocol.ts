/**
 * fiffel-plugin: 协议：为渲染层提供插件视图产物与共享 SDK 模块。
 *   fiffel-plugin://<插件id>/<文件名>   读取该插件产物目录下的白名单文件
 *   fiffel-plugin://<插件id>/assets/... 读取皮肤产物 assets/ 下的字体与图片
 *   fiffel-plugin://__sdk__/<文件名>    读取 out/sdk/ 下的共享模块
 * 文件名白名单校验，禁止路径穿越；协议特权必须在 app ready 之前注册。
 */
import { protocol } from 'electron'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import { getAppSettings } from './app-settings'
import { pluginDirOf } from './plugin-loader'

const SCHEME = 'fiffel-plugin'
const SDK_HOST = '__sdk__'

/** 插件 id 规则与 plugin-host 的 manifest 校验保持一致 */
const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** 插件产物目录允许对外提供的文件 */
const PLUGIN_FILES = new Set(['plugin.json', 'view.js', 'style.css'])

/** 皮肤资产子目录与其允许的静态资源扩展名（字体、图片） */
const ASSET_DIR = 'assets'
const ASSET_EXTENSIONS = new Set([
  '.woff2',
  '.woff',
  '.ttf',
  '.otf',
  '.eot',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
  '.ico',
  '.bmp'
])

/** 插件产物相对路径白名单：根目录白名单文件，或 assets/ 下白名单扩展名的资源 */
function isAllowedPluginPath(raw: string): boolean {
  if (!raw || raw.includes('%') || raw.includes('\\')) return false
  if (PLUGIN_FILES.has(raw)) return true
  if (!raw.startsWith(`${ASSET_DIR}/`)) return false
  const segments = raw.split('/')
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') return false
  }
  return ASSET_EXTENSIONS.has(path.extname(raw).toLowerCase())
}

/** 共享 SDK 模块产物允许对外提供的文件 */
const SDK_FILES = new Set([
  'react.js',
  'react-jsx-runtime.js',
  'react-dom.js',
  'react-dom-client.js',
  'sdk-renderer.js',
  'sdk-theme.js',
  'sdk-paths.js'
])

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp'
}

/** 必须在 app ready 之前调用 */
export function registerPluginProtocolSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true
      }
    }
  ])
}

function notFound(): Response {
  return new Response('Not Found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8' }
  })
}

/** 读文件前确认目标仍在基准目录内（防路径穿越），再按扩展名给出内容类型 */
async function serveFile(baseDir: string, fileName: string): Promise<Response> {
  const target = path.resolve(baseDir, fileName)
  const rel = path.relative(path.resolve(baseDir), target)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return notFound()
  let raw: Buffer
  try {
    raw = await fsp.readFile(target)
  } catch {
    return notFound()
  }
  const body = new Uint8Array(raw)
  const contentType = CONTENT_TYPES[path.extname(fileName).toLowerCase()] ?? 'application/octet-stream'
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': contentType,
      // 页面来源（file:// 或 dev 的 localhost）与 fiffel-plugin:// 不同源，模块脚本需要 CORS 头
      'access-control-allow-origin': '*',
      'cache-control': 'no-cache'
    }
  })
}

function sdkDir(): string {
  // 共享模块放在 out/sdk：electron-vite 的 renderer 构建会清空 out/renderer，不能放在那里
  return path.join(__dirname, '..', 'sdk')
}

async function handleRequest(request: Request): Promise<Response> {
  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    return notFound()
  }
  if (url.protocol !== `${SCHEME}:`) return notFound()

  const host = url.hostname
  const raw = url.pathname.replace(/^\/+/, '')
  // 编码字符一律不进入白名单
  if (!raw || raw.includes('%')) return notFound()

  if (host === SDK_HOST) {
    // SDK 模块只取根目录单段文件名
    if (raw.includes('/') || !SDK_FILES.has(raw)) return notFound()
    return serveFile(sdkDir(), raw)
  }

  if (!PLUGIN_ID_PATTERN.test(host) || !isAllowedPluginPath(raw)) return notFound()
  if (getAppSettings().disabledPlugins.includes(host)) return notFound()
  const dir = pluginDirOf(host)
  if (!dir) return notFound()
  return serveFile(dir, raw)
}

/** 必须在 app ready 之后调用 */
export function attachPluginProtocol(): void {
  try {
    protocol.handle(SCHEME, handleRequest)
  } catch (err) {
    console.error(`注册 ${SCHEME}: 协议失败`, err)
  }
}
