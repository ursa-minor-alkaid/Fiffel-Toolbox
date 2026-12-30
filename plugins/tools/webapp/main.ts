import {
  defineHandler,
  defineManifest,
  definePlugin,
  expectArray,
  expectBoolean,
  expectObject,
  expectString,
  optionalStringValue
} from '@fiffel/sdk/main'
import type { PluginContext, PluginHandler, ProtocolHandler } from '@fiffel/sdk/main'
import manifestJson from './plugin.json'
import {
  basename,
  dirname,
  extname,
  isAbsolute,
  joinPath,
  relativePath,
  resolvePath,
  sep
} from '@fiffel/sdk/paths'

const manifest = defineManifest(manifestJson)

export interface WebApp {
  id: string
  name: string
  file: string
  dir: string
  addedAt: number
  /** 所属分组 id，空字符串或缺失表示未分组 */
  groupId?: string
  missing: boolean
}

export interface AppGroup {
  id: string
  name: string
  collapsed: boolean
}

export interface StorageOp {
  op: 'set' | 'remove' | 'clear'
  key?: string
  value?: string
}

/** 全局导入导出的应用登记：不含本机文件路径与缺失状态 */
interface PortableApp {
  id: string
  name: string
  addedAt: number
  groupId: string
}

interface PortableGroup {
  id: string
  name: string
  collapsed: boolean
}

/** 全局导入导出的 HTML Hub 数据，应用注入的 localStorage 单独放在 appData */
interface PortableWebappData {
  apps: PortableApp[]
  groups: PortableGroup[]
  appData: Record<string, Record<string, string>>
}

const APP_NAMESPACE = 'apps'
const GROUP_NAMESPACE = 'groups'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
}

const newId = (ctx: PluginContext): string => `a${ctx.randomId(6)}`
const newGroupId = (ctx: PluginContext): string => `g${ctx.randomId(6)}`

/** 序列化进 <script> 时避免提前闭合标签与行分隔符问题 */
const asScriptJson = (value: unknown): string =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '')

/**
 * 注入的适配层：用内存对象顶替 localStorage，
 * 初始值来自服务端快照，写入合并后异步回传主进程。
 */
function buildShim(appId: string, snapshot: Record<string, string>): string {
  return `<script>(function(){
  "use strict";
  var ID = ${asScriptJson(appId)};
  var seed = ${asScriptJson(snapshot)};

  function createStore(initial, onFlush) {
    var data = {};
    for (var k in initial) { if (Object.prototype.hasOwnProperty.call(initial, k)) data[k] = String(initial[k]); }
    var store = {
      getItem: function(k) {
        k = String(k);
        return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null;
      },
      setItem: function(k, v) {
        k = String(k); v = String(v);
        var old = store.getItem(k);
        if (old === v) return;
        data[k] = v;
        emit(k, old, v);
        onFlush({ op: "set", key: k, value: v });
      },
      removeItem: function(k) {
        k = String(k);
        if (!Object.prototype.hasOwnProperty.call(data, k)) return;
        var old = data[k];
        delete data[k];
        emit(k, old, null);
        onFlush({ op: "remove", key: k });
      },
      clear: function() {
        var keys = Object.keys(data);
        data = {};
        onFlush({ op: "clear" });
        for (var i = 0; i < keys.length; i++) emit(keys[i], null, null);
      },
      key: function(i) {
        var keys = Object.keys(data);
        i = Number(i);
        return i >= 0 && i < keys.length ? keys[i] : null;
      }
    };
    function emit(key, oldValue, newValue) {
      try {
        window.dispatchEvent(new StorageEvent("storage", {
          key: key, oldValue: oldValue, newValue: newValue,
          url: location.href, storageArea: store
        }));
      } catch (e) {}
    }
    Object.defineProperty(store, "length", { get: function(){ return Object.keys(data).length; } });
    Object.defineProperty(store, "__tbx", { value: true, enumerable: false });
    return store;
  }

  var queue = [];
  var scheduled = false;
  function post() {
    if (!queue.length) return;
    var ops = queue;
    queue = [];
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __tbx: 1, appId: ID, ops: ops }, "*");
      }
    } catch (e) {}
  }
  /* 立即在微任务中发送，避免 iframe 被移除时尚未到期的定时器连同写入一起丢失 */
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    Promise.resolve().then(function(){ scheduled = false; post(); });
  }
  function enqueue(op) {
    queue.push(op);
    schedule();
  }

  var local = createStore(seed, enqueue);
  var session = createStore({}, function(){});

  function define(name, value) {
    try {
      Object.defineProperty(window, name, { configurable: true, get: function(){ return value; }, set: function(){} });
    } catch (e) {
      try { window[name] = value; } catch (e2) {}
    }
  }
  define("localStorage", local);
  define("sessionStorage", session);

  window.addEventListener("pagehide", post);
  window.addEventListener("beforeunload", post);
  document.addEventListener("visibilitychange", function(){
    if (document.visibilityState === "hidden") post();
  });
  setInterval(post, 1500);

  /* 焦点在页面内时，Esc 也能退出沉浸模式 */
  window.addEventListener("keydown", function(event){
    if (event.key !== "Escape") return;
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __tbx: 4, appId: ID }, "*");
      }
    } catch (e) {}
  });
})();</script>`
}

/**
 * 页面运行探针：捕获运行期错误、未处理的 Promise 拒绝、资源加载失败与控制台告警，
 * 转发给宿主展示，避免页面出错后没有任何反馈。
 */
function buildProbe(appId: string): string {
  return `<script>(function(){
  "use strict";
  var ID = ${asScriptJson(appId)};
  var MAX = 1800;
  var lastMessage = "";
  var lastAt = 0;

  function clip(value) {
    var text;
    if (typeof value === "string") text = value;
    else if (value && typeof value.stack === "string") text = value.stack;
    else if (value && typeof value.message === "string") text = value.message;
    else {
      try { text = JSON.stringify(value); } catch (e) { text = String(value); }
    }
    if (typeof text !== "string") text = String(value);
    return text.length > MAX ? text.slice(0, MAX) + " ..." : text;
  }

  function send(level, message) {
    var body = clip(message);
    var now = Date.now();
    if (body === lastMessage && now - lastAt < 800) return;
    lastMessage = body;
    lastAt = now;
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __tbx: 2, appId: ID, level: level, message: body, at: now }, "*");
      }
    } catch (e) {}
  }

  window.addEventListener("error", function(event) {
    var target = event.target;
    if (target && target !== window && target.tagName) {
      var src = target.currentSrc || target.src || target.href || "";
      send("error", "资源加载失败 " + target.tagName.toLowerCase() + " " + src);
      return;
    }
    var where = event.filename ? " (" + event.filename + ":" + (event.lineno || 0) + ")" : "";
    var stack = event.error && event.error.stack ? "\\n" + event.error.stack : "";
    send("error", (event.message || "脚本错误") + where + stack);
  }, true);

  window.addEventListener("unhandledrejection", function(event) {
    send("error", "未处理的 Promise 拒绝 " + clip(event.reason));
  });

  var nativeError = console.error;
  var nativeWarn = console.warn;
  console.error = function() {
    var parts = [];
    for (var i = 0; i < arguments.length; i += 1) parts.push(clip(arguments[i]));
    send("error", parts.join(" "));
    return nativeError.apply(console, arguments);
  };
  console.warn = function() {
    var parts = [];
    for (var i = 0; i < arguments.length; i += 1) parts.push(clip(arguments[i]));
    return nativeWarn.apply(console, arguments);
  };
})();</script>`
}

function injectShim(html: string, appId: string, snapshot: Record<string, string>): string {
  const injected = buildShim(appId, snapshot) + buildProbe(appId)
  const head = html.match(/<head[^>]*>/i)
  if (head && head.index !== undefined) {
    const at = head.index + head[0].length
    return html.slice(0, at) + injected + html.slice(at)
  }
  return injected + html
}

async function storedApps(ctx: PluginContext): Promise<Omit<WebApp, 'missing'>[]> {
  const list = await ctx.storage.get<Omit<WebApp, 'missing'>[]>(APP_NAMESPACE, [])
  if (!Array.isArray(list)) throw new Error('应用登记存储格式异常，已停止读写以避免覆盖数据')
  return list
}

async function storedGroups(ctx: PluginContext): Promise<AppGroup[]> {
  const list = await ctx.storage.get<AppGroup[]>(GROUP_NAMESPACE, [])
  if (!Array.isArray(list)) throw new Error('分组存储格式异常，已停止读写以避免覆盖数据')
  return list
}

async function readApps(ctx: PluginContext): Promise<WebApp[]> {
  const stored = await storedApps(ctx)
  return Promise.all(
    stored.map(async (app) => {
      let missing = false
      try {
        await ctx.fs.statAt(app.file)
      } catch {
        missing = true
      }
      return { ...app, missing }
    })
  )
}

const dataKey = (appId: string): string => `data_${appId}`

/* ---------- 存储数据目录 ---------- */

const STORAGE_DIR_KEY = 'storageDir'

interface StorageInfo {
  dir: string
  fileCount: number
}

interface DataFile {
  id: string
  name: string
  file: string
  updatedAt: number
  data: Record<string, string>
}

const defaultStorageDir = (ctx: PluginContext): string =>
  joinPath(ctx.dataPath, 'storage')

async function resolveStorageDir(ctx: PluginContext): Promise<string> {
  const configured = await ctx.storage.get<string>(STORAGE_DIR_KEY, '')
  const dir = configured.trim() ? resolvePath(configured.trim()) : defaultStorageDir(ctx)
  await ctx.fs.mkdirAt(dir)
  return dir
}

/** 解析应用数据文件路径，并断言其位于存储目录内，防止通过 id 穿越路径 */
const dataFilePath = (dir: string, appId: string): string => {
  const root = resolvePath(dir)
  const target = resolvePath(root, `${appId}.json`)
  const relative = relativePath(root, target)
  if (
    !relative ||
    isAbsolute(relative) ||
    relative.startsWith('..') ||
    relative.includes(sep)
  ) {
    throw new Error('非法的应用标识')
  }
  return target
}

async function countDataFiles(ctx: PluginContext, dir: string): Promise<number> {
  try {
    const entries = await ctx.fs.listAt(dir)
    return entries.filter((name) => name.endsWith('.json')).length
  } catch {
    return 0
  }
}

async function writeDataFile(
  ctx: PluginContext,
  dir: string,
  app: Pick<WebApp, 'id' | 'name' | 'file'>,
  data: Record<string, string>
): Promise<void> {
  const payload: DataFile = {
    id: app.id,
    name: app.name,
    file: app.file,
    updatedAt: Date.now(),
    data
  }
  const target = dataFilePath(dir, app.id)
  const tmp = `${target}.${Date.now()}.tmp`
  try {
    await ctx.fs.writeTextAt(tmp, JSON.stringify(payload, null, 2))
    await ctx.fs.renameAt(tmp, target)
  } catch (err) {
    try {
      await ctx.fs.removeAt(tmp)
    } catch {
      /* 临时文件可能已被移走 */
    }
    throw err
  }
}

/** 数据文件损坏时另存副本并报错，保留原文件避免后续写入覆盖 */
async function backupCorrupt(ctx: PluginContext, file: string, reason: string): Promise<never> {
  const backupPath = `${file}.corrupt-${Date.now()}`
  let saved: string | null = null
  try {
    await ctx.fs.copyAt(file, backupPath)
    saved = backupPath
  } catch {
    /* 备份失败也继续报错，原文件保持不动 */
  }
  throw new Error(
    saved
      ? `应用存储数据文件已损坏（${reason}），原文件已备份到 ${saved}，已停止读写以避免覆盖数据`
      : `应用存储数据文件已损坏（${reason}），且备份失败，已停止读写以避免覆盖数据`
  )
}

/** 读取应用数据；仅文件不存在时把旧版存储迁移到文件 */
async function readAppData(ctx: PluginContext, app: WebApp): Promise<Record<string, string>> {
  const dir = await resolveStorageDir(ctx)
  const file = dataFilePath(dir, app.id)
  let raw: string
  try {
    raw = await ctx.fs.readTextAt(file)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      throw new Error(`读取应用存储数据失败（${code ?? '未知错误'}），已停止读写以避免覆盖数据`)
    }
    const legacy = await ctx.storage.get<Record<string, string>>(dataKey(app.id), {})
    if (legacy && typeof legacy === 'object' && Object.keys(legacy).length) {
      await writeDataFile(ctx, dir, app, legacy)
      await ctx.storage.set(dataKey(app.id), {})
    }
    return legacy && typeof legacy === 'object' ? legacy : {}
  }
  let parsed: Partial<DataFile> | null
  try {
    parsed = JSON.parse(raw) as Partial<DataFile> | null
  } catch (error) {
    return backupCorrupt(ctx, file, error instanceof Error ? error.message : 'JSON 解析失败')
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !parsed.data ||
    typeof parsed.data !== 'object' ||
    Array.isArray(parsed.data)
  ) {
    return backupCorrupt(ctx, file, '缺少有效的 data 字段')
  }
  return parsed.data
}

/** 把已有数据文件复制到新目录，目标已存在的文件不覆盖 */
async function copyDataFiles(ctx: PluginContext, source: string, target: string): Promise<void> {
  if (source === target) return
  let entries: string[]
  try {
    entries = await ctx.fs.listAt(source)
  } catch {
    return
  }
  for (const name of entries) {
    if (!name.endsWith('.json')) continue
    const to = joinPath(target, name)
    try {
      await ctx.fs.statAt(to)
      continue
    } catch {
      /* 目标不存在，可以复制 */
    }
    try {
      await ctx.fs.copyAt(joinPath(source, name), to)
    } catch {
      /* 单个文件失败不影响整体切换 */
    }
  }
}

async function storageInfoOf(ctx: PluginContext): Promise<StorageInfo> {
  const dir = await resolveStorageDir(ctx)
  return { dir, fileCount: await countDataFiles(ctx, dir) }
}

/** 切换存储目录：先把旧目录的 json 复制过去，再写配置 */
async function switchStorageDir(ctx: PluginContext, target: string): Promise<StorageInfo> {
  const source = await resolveStorageDir(ctx)
  const next = resolvePath(target)
  await ctx.fs.mkdirAt(next)
  await copyDataFiles(ctx, source, next)
  await ctx.storage.set(STORAGE_DIR_KEY, next === defaultStorageDir(ctx) ? '' : next)
  return { dir: next, fileCount: await countDataFiles(ctx, next) }
}

async function serve(request: Request, ctx: PluginContext): Promise<Response> {
  const url = new URL(request.url)
  const appId = url.hostname.toLowerCase()
  const apps = await readApps(ctx)
  const app = apps.find((item) => item.id === appId)
  if (!app) return new Response('应用未登记', { status: 404 })

  let relative = decodeURIComponent(url.pathname).replace(/^\/+/, '')
  if (!relative) relative = basename(app.file)

  const target = resolvePath(app.dir, relative)
  if (target !== app.dir && !target.startsWith(app.dir + sep)) {
    return new Response('越权访问', { status: 403 })
  }

  const ext = extname(target).toLowerCase()
  if (ext === '.html' || ext === '.htm') {
    let text: string
    try {
      text = await ctx.fs.readTextAt(target)
    } catch {
      return new Response('文件不存在', { status: 404 })
    }
    return new Response(injectShim(text, appId, await readAppData(ctx, app)), {
      headers: {
        'content-type': MIME['.html'],
        'cache-control': 'no-store'
      }
    })
  }

  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = await ctx.fs.readBytesAt(target)
  } catch {
    return new Response('文件不存在', { status: 404 })
  }

  return new Response(bytes, {
    headers: { 'content-type': MIME[ext] ?? 'application/octet-stream' }
  })
}

function mergeOps(current: Record<string, string>, ops: StorageOp[]): Record<string, string> {
  const next = { ...current }
  for (const op of ops) {
    if (op.op === 'clear') {
      for (const key of Object.keys(next)) delete next[key]
      continue
    }
    if (typeof op.key !== 'string') continue
    if (op.op === 'set') next[op.key] = String(op.value ?? '')
    else if (op.op === 'remove') delete next[op.key]
  }
  return next
}

/** 同一应用的写入串行化，避免多批 ops 并发读改写丢更新 */
const writeChains = new Map<string, Promise<unknown>>()

function serialize<T>(appId: string, task: () => Promise<T>): Promise<T> {
  const previous = writeChains.get(appId) ?? Promise.resolve()
  const next = previous.then(task, task)
  writeChains.set(
    appId,
    next.catch(() => undefined)
  )
  return next
}

/** 校验允许空字符串的文本字段 */
function expectText(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} 必须是字符串`)
  return value
}

function parseIdInput(raw: unknown, method: string): { id: string } {
  const label = `webapp.${method} 入参`
  const input = expectObject(raw, label)
  return { id: expectString(input.id, `${label}.id`) }
}

function parseIdListInput(raw: unknown, method: string): { ids: string[] } {
  const label = `webapp.${method} 入参`
  const input = expectObject(raw, label)
  if (input.ids === undefined || input.ids === null) return { ids: [] }
  const list = expectArray(input.ids, `${label}.ids`)
  return {
    ids: list.map((item, index) => expectText(item, `${label}.ids[${index}]`))
  }
}

function parseCreateGroupInput(raw: unknown): { name: string } {
  const label = 'webapp.createGroup 入参'
  const input = expectObject(raw, label)
  return { name: optionalStringValue(input.name, `${label}.name`) ?? '' }
}

function parseRenameGroupInput(raw: unknown): { id: string; name: string } {
  const label = 'webapp.renameGroup 入参'
  const input = expectObject(raw, label)
  return {
    id: expectString(input.id, `${label}.id`),
    name: optionalStringValue(input.name, `${label}.name`) ?? ''
  }
}

function parseSetGroupCollapsedInput(raw: unknown): { id: string; collapsed: boolean } {
  const label = 'webapp.setGroupCollapsed 入参'
  const input = expectObject(raw, label)
  return {
    id: expectString(input.id, `${label}.id`),
    collapsed:
      input.collapsed === undefined || input.collapsed === null
        ? false
        : expectBoolean(input.collapsed, `${label}.collapsed`)
  }
}

function parseAssignGroupInput(raw: unknown): { id: string; groupId: string } {
  const label = 'webapp.assignGroup 入参'
  const input = expectObject(raw, label)
  return {
    id: expectString(input.id, `${label}.id`),
    groupId: optionalStringValue(input.groupId, `${label}.groupId`) ?? ''
  }
}

function parseStatInput(raw: unknown): { id?: string } {
  const label = 'webapp.stat 入参'
  const input: Record<string, unknown> =
    raw === undefined || raw === null ? {} : expectObject(raw, label)
  return { id: optionalStringValue(input.id, `${label}.id`) }
}

function parseAddInput(raw: unknown): { file?: string } {
  const label = 'webapp.add 入参'
  const input: Record<string, unknown> =
    raw === undefined || raw === null ? {} : expectObject(raw, label)
  return { file: optionalStringValue(input.file, `${label}.file`) }
}

function parseRemoveInput(raw: unknown): { id: string; deleteData: boolean } {
  const label = 'webapp.remove 入参'
  const input = expectObject(raw, label)
  return {
    id: expectString(input.id, `${label}.id`),
    deleteData:
      input.deleteData === undefined || input.deleteData === null
        ? false
        : expectBoolean(input.deleteData, `${label}.deleteData`)
  }
}

function parseRenameInput(raw: unknown): { id: string; name: string } {
  const label = 'webapp.rename 入参'
  const input = expectObject(raw, label)
  return {
    id: expectString(input.id, `${label}.id`),
    name: optionalStringValue(input.name, `${label}.name`) ?? ''
  }
}

function parseApplyOpsInput(raw: unknown): { id: string; ops: StorageOp[] } {
  const label = 'webapp.applyOps 入参'
  const input = expectObject(raw, label)
  const id = expectString(input.id, `${label}.id`)
  const rawOps =
    input.ops === undefined || input.ops === null ? [] : expectArray(input.ops, `${label}.ops`)
  const ops = rawOps.map((item, index): StorageOp => {
    const itemLabel = `${label}.ops[${index}]`
    const op = expectObject(item, itemLabel)
    const kind = expectString(op.op, `${itemLabel}.op`)
    if (kind === 'clear') {
      const key = optionalStringValue(op.key, `${itemLabel}.key`)
      return key === undefined ? { op: 'clear' } : { op: 'clear', key }
    }
    if (kind === 'set' || kind === 'remove') {
      const key = expectText(op.key, `${itemLabel}.key`)
      if (kind === 'remove') return { op: 'remove', key }
      return { op: 'set', key, value: expectText(op.value, `${itemLabel}.value`) }
    }
    throw new Error(`${itemLabel}.op 必须是 set、remove 或 clear`)
  })
  return { id, ops }
}

function parsePortableImportPayload(raw: unknown): Record<string, unknown> {
  const label = 'webapp.portableImport 入参'
  if (raw === undefined || raw === null) return {}
  return expectObject(raw, label)
}

const protocolHandlers: Record<string, ProtocolHandler> = {
  tbx: (request, ctx) => serve(request, ctx)
}

const handlers: Record<string, PluginHandler> = {
    async list(_args, ctx): Promise<WebApp[]> {
      return readApps(ctx)
    },

    async listGroups(_args, ctx): Promise<AppGroup[]> {
      return storedGroups(ctx)
    },

    createGroup: defineHandler({
      input: parseCreateGroupInput,
      run: async ({ name }, ctx): Promise<AppGroup[]> => {
        const groups = await storedGroups(ctx)
        const next = [
          ...groups,
          { id: newGroupId(ctx), name: name.trim() || '新建分组', collapsed: false }
        ]
        await ctx.storage.set(GROUP_NAMESPACE, next)
        return next
      }
    }),

    renameGroup: defineHandler({
      input: parseRenameGroupInput,
      run: async ({ id, name }, ctx): Promise<AppGroup[]> => {
        const groups = await storedGroups(ctx)
        const target = groups.find((group) => group.id === id)
        if (!target) throw new Error('分组不存在')
        const renamed = name.trim() || target.name
        const next = groups.map((group) => (group.id === id ? { ...group, name: renamed } : group))
        await ctx.storage.set(GROUP_NAMESPACE, next)
        return next
      }
    }),

    setGroupCollapsed: defineHandler({
      input: parseSetGroupCollapsedInput,
      run: async ({ id, collapsed }, ctx): Promise<AppGroup[]> => {
        const groups = await storedGroups(ctx)
        if (!groups.some((group) => group.id === id)) throw new Error('分组不存在')
        const next = groups.map((group) =>
          group.id === id ? { ...group, collapsed: Boolean(collapsed) } : group
        )
        await ctx.storage.set(GROUP_NAMESPACE, next)
        return next
      }
    }),

    /** 按前端拖拽后的顺序重排分组 */
    reorderGroups: defineHandler({
      input: (raw: unknown) => parseIdListInput(raw, 'reorderGroups'),
      run: async ({ ids }, ctx): Promise<AppGroup[]> => {
        const groups = await storedGroups(ctx)
        const byId = new Map(groups.map((group) => [group.id, group]))
        const next: AppGroup[] = []

        for (const id of ids) {
          const group = byId.get(id)
          if (!group) continue
          next.push(group)
          byId.delete(id)
        }

        for (const group of byId.values()) {
          next.push(group)
        }

        await ctx.storage.set(GROUP_NAMESPACE, next)
        return next
      }
    }),

    /** 删除分组本身，分组下的页面回到未分组区域 */
    removeGroup: defineHandler({
      input: (raw: unknown) => parseIdInput(raw, 'removeGroup'),
      run: async ({ id }, ctx): Promise<{ groups: AppGroup[]; apps: WebApp[] }> => {
        const groups = await storedGroups(ctx)
        if (!groups.some((group) => group.id === id)) throw new Error('分组不存在')

        const nextGroups = groups.filter((group) => group.id !== id)
        await ctx.storage.set(GROUP_NAMESPACE, nextGroups)

        const apps = await storedApps(ctx)
        if (apps.some((app) => app.groupId === id)) {
          await ctx.storage.set(
            APP_NAMESPACE,
            apps.map((app) => (app.groupId === id ? { ...app, groupId: '' } : app))
          )
        }

        return { groups: nextGroups, apps: await readApps(ctx) }
      }
    }),

    /** 把单个页面归类到分组，groupId 为空表示移出分组 */
    assignGroup: defineHandler({
      input: parseAssignGroupInput,
      run: async ({ id, groupId }, ctx): Promise<WebApp[]> => {
        const apps = await storedApps(ctx)
        if (!apps.some((app) => app.id === id)) throw new Error('应用未登记')

        const nextGroup = groupId
        if (nextGroup && !(await storedGroups(ctx)).some((group) => group.id === nextGroup)) {
          throw new Error('分组不存在')
        }

        await ctx.storage.set(
          APP_NAMESPACE,
          apps.map((app) => (app.id === id ? { ...app, groupId: nextGroup } : app))
        )
        return readApps(ctx)
      }
    }),

    /** 源文件时间戳与体积，前端轮询判断文件是否被外部编辑 */
    stat: defineHandler({
      input: parseStatInput,
      run: async ({ id }, ctx): Promise<{ missing: boolean; mtime: number; size: number }> => {
        const app = (await storedApps(ctx)).find((item) => item.id === id)
        if (!app) return { missing: true, mtime: 0, size: 0 }
        try {
          const info = await ctx.fs.statAt(app.file)
          return { missing: false, mtime: info.mtimeMs, size: info.size }
        } catch {
          return { missing: true, mtime: 0, size: 0 }
        }
      }
    }),

    add: defineHandler({
      input: parseAddInput,
      run: async ({ file }, ctx): Promise<WebApp[]> => {
        const picked = file ?? (await ctx.pickFile([{ name: 'HTML', extensions: ['html', 'htm'] }]))
        if (!picked) return readApps(ctx)
        if (!/\.html?$/i.test(picked)) throw new Error('只能登记 .html 或 .htm 文件')

        const absolute = resolvePath(picked)
        const apps = await readApps(ctx)
        if (apps.some((app) => app.file.toLowerCase() === absolute.toLowerCase())) return apps

        const app = {
          id: newId(ctx),
          name: basename(absolute).replace(/\.html?$/i, ''),
          file: absolute,
          dir: dirname(absolute),
          addedAt: Date.now()
        }
        await ctx.storage.set(APP_NAMESPACE, [...apps.map(({ missing, ...rest }) => rest), app])
        return readApps(ctx)
      }
    }),

    /** 按前端拖拽后的顺序重排登记列表 */
    reorder: defineHandler({
      input: (raw: unknown) => parseIdListInput(raw, 'reorder'),
      run: async ({ ids }, ctx): Promise<WebApp[]> => {
        const apps = await readApps(ctx)
        const byId = new Map(apps.map((app) => [app.id, app]))
        const next: Omit<WebApp, 'missing'>[] = []

        for (const id of ids) {
          const app = byId.get(id)
          if (!app) continue
          const { missing, ...rest } = app
          next.push(rest)
          byId.delete(id)
        }

        for (const app of byId.values()) {
          const { missing, ...rest } = app
          next.push(rest)
        }

        await ctx.storage.set(APP_NAMESPACE, next)
        return readApps(ctx)
      }
    }),

    remove: defineHandler({
      input: parseRemoveInput,
      run: async ({ id, deleteData }, ctx): Promise<WebApp[]> => {
        return serialize(id, async () => {
          const apps = await readApps(ctx)
          if (!apps.some((app) => app.id === id)) throw new Error('应用未登记')
          await ctx.storage.set(
            APP_NAMESPACE,
            apps.filter((app) => app.id !== id).map(({ missing, ...rest }) => rest)
          )
          if (deleteData) {
            const dir = await resolveStorageDir(ctx)
            const file = dataFilePath(dir, id)
            await ctx.fs.removeAt(file)
            await ctx.storage.set(dataKey(id), {})
          }
          return readApps(ctx)
        })
      }
    }),

    rename: defineHandler({
      input: parseRenameInput,
      run: async ({ id, name }, ctx): Promise<WebApp[]> => {
        return serialize(id, async () => {
          const apps = await readApps(ctx)
          const target = apps.find((app) => app.id === id)
          const renamed = name.trim() || target?.name || ''
          const data = target ? await readAppData(ctx, target) : null
          await ctx.storage.set(
            APP_NAMESPACE,
            apps.map((app) => {
              const { missing, ...rest } = app
              return app.id === id ? { ...rest, name: renamed } : rest
            })
          )
          if (target && data) {
            const dir = await resolveStorageDir(ctx)
            await writeDataFile(ctx, dir, { ...target, name: renamed }, data)
          }
          return readApps(ctx)
        })
      }
    }),

    readData: defineHandler({
      input: (raw: unknown) => parseIdInput(raw, 'readData'),
      run: async ({ id }, ctx): Promise<Record<string, string>> => {
        const app = (await readApps(ctx)).find((item) => item.id === id)
        if (!app) return {}
        return readAppData(ctx, app)
      }
    }),

    applyOps: defineHandler({
      input: parseApplyOpsInput,
      run: async ({ id, ops }, ctx): Promise<{ count: number }> => {
        return serialize(id, async () => {
          // 落盘前二次确认应用仍在登记列表中，避免删除后数据被回写复活
          const registered = (await storedApps(ctx)).find((item) => item.id === id)
          if (!registered) throw new Error('应用未登记')
          const app: WebApp = { ...registered, missing: false }
          const current = await readAppData(ctx, app)
          const next = mergeOps(current, ops)
          const dir = await resolveStorageDir(ctx)
          await writeDataFile(ctx, dir, app, next)
          return { count: Object.keys(next).length }
        })
      }
    }),

    clearData: defineHandler({
      input: (raw: unknown) => parseIdInput(raw, 'clearData'),
      run: async ({ id }, ctx): Promise<{ count: number }> => {
        return serialize(id, async () => {
          const app = (await storedApps(ctx)).find((item) => item.id === id)
          const dir = await resolveStorageDir(ctx)
          if (app) await writeDataFile(ctx, dir, app, {})
          await ctx.storage.set(dataKey(id), {})
          return { count: 0 }
        })
      }
    }),

    async exportAll(_args, ctx): Promise<{ savedTo: string | null; appCount: number }> {
      const apps = await readApps(ctx)
      const exported = await Promise.all(
        apps.map(async (app) => ({
          name: app.name,
          file: app.file,
          data: await readAppData(ctx, app)
        }))
      )
      const stamp = new Date().toISOString().slice(0, 10)
      const saved = await ctx.saveFile(
        `html-apps-${stamp}.json`,
        JSON.stringify({ exportedAt: new Date().toISOString(), apps: exported }, null, 2),
        [{ name: 'JSON', extensions: ['json'] }]
      )
      return { savedTo: saved, appCount: apps.length }
    },

    /** 导出单个应用的存储数据 */
    exportOne: defineHandler({
      input: (raw: unknown) => parseIdInput(raw, 'exportOne'),
      run: async ({ id }, ctx): Promise<{ savedTo: string | null; keyCount: number }> => {
        const app = (await readApps(ctx)).find((item) => item.id === id)
        if (!app) throw new Error('应用未登记')
        const data = await readAppData(ctx, app)
        const stamp = new Date().toISOString().slice(0, 10)
        const safe = app.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'html-app'
        const saved = await ctx.saveFile(
          `${safe}-${stamp}.json`,
          JSON.stringify(
            { exportedAt: new Date().toISOString(), name: app.name, file: app.file, data },
            null,
            2
          ),
          [{ name: 'JSON', extensions: ['json'] }]
        )
        return { savedTo: saved, keyCount: Object.keys(data).length }
      }
    }),

    reveal: defineHandler({
      input: (raw: unknown) => parseIdInput(raw, 'reveal'),
      run: async ({ id }, ctx): Promise<boolean> => {
        const apps = await readApps(ctx)
        const app = apps.find((item) => item.id === id)
        if (!app) throw new Error('应用未登记')
        const error = await ctx.openPath(app.dir)
        if (error) throw new Error(error)
        return true
      }
    }),

    /** 当前存储数据目录与文件数 */
    async storageInfo(_args, ctx): Promise<StorageInfo> {
      return storageInfoOf(ctx)
    },

    /** 打开存储数据目录 */
    async openStorage(_args, ctx): Promise<StorageInfo> {
      const info = await storageInfoOf(ctx)
      const error = await ctx.openPath(info.dir)
      if (error) throw new Error(error)
      return info
    },

    /** 更换存储数据目录；取消选择时返回 null */
    async chooseStorage(_args, ctx): Promise<StorageInfo | null> {
      const picked = await ctx.pickDirectory()
      if (!picked) return null
      return switchStorageDir(ctx, picked)
    },

    /** 恢复默认存储数据目录 */
    async resetStorage(_args, ctx): Promise<StorageInfo> {
      return switchStorageDir(ctx, defaultStorageDir(ctx))
    },

    /** 全局数据导出：只导出应用登记、分组与注入数据，不含文件路径与本机存储目录 */
    async portableExport(_args, ctx): Promise<PortableWebappData> {
      const apps = await readApps(ctx)
      const groups = await storedGroups(ctx)
      const appData: Record<string, Record<string, string>> = {}
      for (const app of apps) {
        appData[app.id] = await readAppData(ctx, app)
      }
      return {
        apps: apps.map((app) => ({
          id: app.id,
          name: app.name,
          addedAt: app.addedAt,
          groupId: app.groupId ?? ''
        })),
        groups: groups.map((group) => ({
          id: group.id,
          name: group.name,
          collapsed: group.collapsed
        })),
        appData
      }
    },

    /**
     * 全局导入：整库覆盖应用登记、分组与注入数据。
     * 导出载荷不含本机路径：同 id 沿用本机现有 file/dir，新 id 置空并按缺失文件显示，需用户在本机重新指定文件。
     */
    portableImport: defineHandler({
      input: parsePortableImportPayload,
      run: async (payload, ctx): Promise<{ appCount: number; groupCount: number }> => {
        // 导入前先读取本机当前登记，建立 id -> 本机路径 映射；读取失败按无本机应用处理
        const localPaths = new Map<string, { file: string; dir: string }>()
        try {
          for (const app of await storedApps(ctx)) {
            localPaths.set(app.id, {
              file: typeof app.file === 'string' ? app.file : '',
              dir: typeof app.dir === 'string' ? app.dir : ''
            })
          }
        } catch {
          /* 本机登记损坏时不影响导入，全部按新 id 处理 */
        }
        if (!Array.isArray(payload.apps)) throw new Error('导入数据格式不正确：缺少 apps 数组')
        if (!Array.isArray(payload.groups)) throw new Error('导入数据格式不正确：缺少 groups 数组')
        if (
          payload.appData !== undefined &&
          (!payload.appData || typeof payload.appData !== 'object' || Array.isArray(payload.appData))
        ) {
          throw new Error('导入数据格式不正确：appData 不是键值对象')
        }
        const dataMap = (payload.appData ?? {}) as Record<string, unknown>

        const appIds = new Set<string>()
        const apps: Omit<WebApp, 'missing'>[] = []
        for (const item of payload.apps) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new Error('导入数据格式不正确：应用条目不是对象')
          }
          const record = item as Record<string, unknown>
          const id = record.id
          const name = record.name
          const addedAt = record.addedAt
          const groupId = record.groupId
          if (
            typeof id !== 'string' ||
            !id ||
            /[\\/:*?"<>|]/.test(id) ||
            id === '.' ||
            id === '..'
          ) {
            throw new Error('导入数据格式不正确：应用标识不合法')
          }
          if (appIds.has(id)) throw new Error(`导入数据格式不正确：应用 id 重复（${id}）`)
          if (typeof name !== 'string') throw new Error('导入数据格式不正确：应用缺少名称')
          if (typeof addedAt !== 'number' || !Number.isFinite(addedAt)) {
            throw new Error('导入数据格式不正确：应用缺少添加时间')
          }
          if (groupId !== undefined && typeof groupId !== 'string') {
            throw new Error('导入数据格式不正确：应用分组字段不正确')
          }
          appIds.add(id)
          // 同 id 沿用本机路径，新 id 置空，由 readApps 的 fs.access 判为缺失文件
          const local = localPaths.get(id)
          apps.push({
            id,
            name,
            file: local ? local.file : '',
            dir: local ? local.dir : '',
            addedAt,
            groupId: typeof groupId === 'string' ? groupId : ''
          })
        }

        const groupIds = new Set<string>()
        const groups: AppGroup[] = []
        for (const item of payload.groups) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new Error('导入数据格式不正确：分组条目不是对象')
          }
          const record = item as Record<string, unknown>
          const id = record.id
          const name = record.name
          const collapsed = record.collapsed
          if (typeof id !== 'string' || !id) throw new Error('导入数据格式不正确：分组缺少 id')
          if (groupIds.has(id)) throw new Error(`导入数据格式不正确：分组 id 重复（${id}）`)
          if (typeof name !== 'string') throw new Error('导入数据格式不正确：分组缺少名称')
          if (collapsed !== undefined && typeof collapsed !== 'boolean') {
            throw new Error('导入数据格式不正确：分组折叠状态不正确')
          }
          groupIds.add(id)
          groups.push({ id, name, collapsed: collapsed === true })
        }

        const appData: Record<string, Record<string, string>> = {}
        for (const app of apps) {
          const raw = dataMap[app.id]
          if (raw === undefined) {
            // 载荷里没有该应用的注入数据时按空处理
            appData[app.id] = {}
            continue
          }
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            throw new Error('导入数据格式不正确：应用数据不是键值对象')
          }
          const entries: Record<string, string> = {}
          for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
            if (typeof value !== 'string') {
              throw new Error('导入数据格式不正确：应用数据值不是字符串')
            }
            entries[key] = value
          }
          appData[app.id] = entries
        }

        // 全部校验通过后再写盘；数据目录取本机当前配置，绝不从载荷读取路径
        const dir = await resolveStorageDir(ctx)
        for (const app of apps) {
          await serialize(app.id, async () => {
            // 本机多出来的旧应用数据文件保留，不在这里删除
            await writeDataFile(ctx, dir, app, appData[app.id] ?? {})
            // 清掉旧版存在插件键值里的注入数据，避免文件缺失时回退到旧值
            await ctx.storage.set(dataKey(app.id), {})
          })
        }
        await ctx.storage.set(APP_NAMESPACE, apps)
        await ctx.storage.set(GROUP_NAMESPACE, groups)
        return { appCount: apps.length, groupCount: groups.length }
      }
    })
}

/** 历史存储键：apps、groups、storageDir 与每个应用的 data_<appId> */
function isLegacyStoreKey(key: string): boolean {
  return (
    key === APP_NAMESPACE ||
    key === GROUP_NAMESPACE ||
    key === STORAGE_DIR_KEY ||
    (key.startsWith('data_') && key.length > 'data_'.length)
  )
}

/** 历史数据在 data/<插件id>.<键>.json 与 webapp-data/，启动时复制到插件数据目录 */
async function migrateLegacy(ctx: PluginContext): Promise<void> {
  try {
    if (await ctx.fs.legacyMigrated()) return
    const prefix = `${manifest.id}.`
    const names = await ctx.fs.listLegacy('data')
    for (const name of names) {
      if (!name.startsWith(prefix) || !name.endsWith('.json')) continue
      const key = name.slice(prefix.length, -'.json'.length)
      if (!key || !isLegacyStoreKey(key)) continue
      await ctx.fs.copyLegacyFile(`data/${name}`, `store/${key}.json`)
    }
    await ctx.fs.copyLegacyDir('webapp-data', 'storage')
    await ctx.fs.markLegacyMigrated()
  } catch (err) {
    console.error('webapp 迁移历史数据失败', err)
  }
}

const lifecycle = { onActivate: migrateLegacy }

export default definePlugin({ manifest, handlers, protocolHandlers, lifecycle })
