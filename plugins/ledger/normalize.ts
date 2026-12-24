import { CURRENCIES } from './calc'
import type {
  Account,
  Category,
  Currency,
  Meta,
  RatePoint,
  Settings,
  StoredTxns,
  Txn,
  TxnType
} from './types'

const SCHEMA_VERSION = 1

const ACCOUNT_TYPE_NAMES: string[] = ['cash', 'bank', 'ewallet', 'credit']

function defaultCategories(): Category[] {
  const expense: Array<[string, string, Array<[string, string]>]> = [
    ['food', '餐饮', [['breakfast', '早餐'], ['lunch', '午餐'], ['dinner', '晚餐'], ['coffee', '咖啡'], ['dining', '外食']]],
    ['transport', '交通', [['metro', '公共交通'], ['taxi', '打车'], ['rail', '火车'], ['flight', '机票']]],
    ['home', '居住', [['rent', '房租'], ['utilities', '水电'], ['internet', '网络']]],
    ['daily', '日用', [['grocery', '生鲜'], ['supplies', '杂货']]],
    ['shopping', '购物', [['clothes', '衣物'], ['device', '数码']]],
    ['health', '医疗', [['clinic', '就诊'], ['pharmacy', '药品']]],
    ['study', '学习', [['books', '书籍'], ['course', '课程']]],
    ['fun', '娱乐', [['movie', '影音'], ['game', '游戏']]],
    ['sub', '订阅', [['stream', '流媒体'], ['software', '软件']]],
    ['travel', '旅行', [['hotel', '住宿'], ['sight', '门票']]],
    ['other', '其他', []]
  ]
  const income: Array<[string, string, Array<[string, string]>]> = [
    ['salary', '工资', []],
    ['grant', '奖学金', []],
    ['refund', '报销', []],
    ['interest', '利息', []],
    ['other-income', '其他', []]
  ]

  const list: Category[] = []
  let order = 0
  for (const [id, name, children] of expense) {
    list.push({ id, name, parentId: null, type: 'expense', order: order++, archived: false })
    for (const [childId, childName] of children) {
      list.push({ id: childId, name: childName, parentId: id, type: 'expense', order: order++, archived: false })
    }
  }
  order = 0
  for (const [id, name, children] of income) {
    list.push({ id, name, parentId: null, type: 'income', order: order++, archived: false })
    for (const [childId, childName] of children) {
      list.push({ id: childId, name: childName, parentId: id, type: 'income', order: order++, archived: false })
    }
  }
  return list
}

function defaultLargeCategories(startOrder = 0): Category[] {
  const large: Array<[string, string, Array<[string, string]>]> = [
    ['large-home', '住房', [['large-house', '购房'], ['large-renovation', '装修']]],
    ['large-vehicle', '车辆', [['large-car', '购车']]],
    ['large-study', '教育', [['large-tuition', '学费']]],
    ['large-health', '医疗', [['large-surgery', '手术']]],
    ['large-travel', '旅行', [['large-trip', '长途']]],
    ['large-other', '其他', []]
  ]
  const list: Category[] = []
  let order = startOrder
  for (const [id, name, children] of large) {
    list.push({ id, name, parentId: null, type: 'large', order: order++, archived: false })
    for (const [childId, childName] of children) {
      list.push({ id: childId, name: childName, parentId: id, type: 'large', order: order++, archived: false })
    }
  }
  return list
}

function defaultAccounts(): Account[] {
  const base = (id: string, name: string, type: Account['type'], order: number, initial = 0): Account => ({
    id,
    name,
    type,
    initial: initial ? { CNY: initial } : {},
    archived: false,
    order
  })
  return [
    base('cash', '现金', 'cash', 0),
    base('alipay', '支付宝', 'ewallet', 1),
    base('bank-card', '银行卡', 'bank', 2),
    base('eur-cash', '欧元现金', 'cash', 3),
    base('n26', 'N26', 'bank', 4),
    base('usd-bank', '美元账户', 'bank', 5)
  ]
}

export function defaultMeta(): Meta {
  const categories = defaultCategories()
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      baseCurrency: 'CNY',
      defaultAccountId: 'alipay',
      lastCategoryId: 'lunch',
      lastCurrency: 'CNY',
      rateUpdatedAt: null
    },
    accounts: defaultAccounts(),
    categories: [...categories, ...defaultLargeCategories(categories.length)],
    rates: [],
    ratesFetchedAt: null
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export const isCurrency = (value: unknown): value is Currency =>
  typeof value === 'string' && (CURRENCIES as string[]).includes(value)

export const isAccountType = (value: unknown): value is Account['type'] =>
  typeof value === 'string' && ACCOUNT_TYPE_NAMES.includes(value)

export const isTxnType = (value: unknown): value is TxnType =>
  value === 'expense' || value === 'income' || value === 'transfer'

const pad = (value: number): string => String(value).padStart(2, '0')

/** 校验 YYYY-MM-DD 且日期真实存在 */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return false
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` === value
}

function uniqueById<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>()
  return list.filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

function normalizeInitial(raw: unknown): Partial<Record<Currency, number>> {
  const initial: Partial<Record<Currency, number>> = {}
  if (!isRecord(raw)) return initial
  for (const currency of CURRENCIES) {
    const value = raw[currency]
    if (isNumber(value)) initial[currency] = Math.round(value)
  }
  return initial
}

export function normalizeAccounts(raw: unknown): Account[] {
  if (!Array.isArray(raw)) return []
  const list: Account[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!id || !name) continue
    list.push({
      id,
      name,
      type: isAccountType(item.type) ? item.type : 'cash',
      initial: normalizeInitial(item.initial),
      archived: Boolean(item.archived),
      order: isNumber(item.order) ? item.order : list.length,
      deleted: Boolean(item.deleted)
    })
  }
  return uniqueById(list)
}

export function normalizeCategories(raw: unknown): Category[] {
  if (!Array.isArray(raw)) return []
  const list: Category[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    if (!id || !name) continue
    list.push({
      id,
      name,
      parentId: typeof item.parentId === 'string' && item.parentId ? item.parentId : null,
      type: item.type === 'income' ? 'income' : item.type === 'large' ? 'large' : 'expense',
      order: isNumber(item.order) ? item.order : list.length,
      archived: Boolean(item.archived)
    })
  }
  const categories = uniqueById(list)
  const ids = new Set(categories.map((item) => item.id))
  for (const category of categories) {
    if (category.parentId && !ids.has(category.parentId)) category.parentId = null
  }
  return categories
}

export function normalizeRates(raw: unknown): RatePoint[] {
  if (!Array.isArray(raw)) return []
  const list: RatePoint[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const date = typeof item.date === 'string' ? item.date : ''
    if (!isIsoDate(date)) continue
    const map: Partial<Record<Currency, number>> = {}
    if (isRecord(item.map)) {
      for (const currency of CURRENCIES) {
        const value = item.map[currency]
        if (isNumber(value) && value > 0) map[currency] = value
      }
    }
    list.push({ date, map })
  }
  return [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 30)
}

export function normalizeSettings(raw: unknown, accounts: Account[], categories: Category[]): Settings {
  const base = defaultMeta().settings
  const liveAccounts = accounts.filter((item) => !item.deleted)
  const fallbackAccount =
    liveAccounts.find((item) => !item.archived)?.id ?? liveAccounts[0]?.id ?? ''
  const fallbackCategory = categories.find((item) => !item.archived)?.id ?? categories[0]?.id ?? ''
  if (!isRecord(raw)) {
    return { ...base, defaultAccountId: fallbackAccount, lastCategoryId: fallbackCategory }
  }
  const defaultAccountId =
    typeof raw.defaultAccountId === 'string' &&
    liveAccounts.some((item) => item.id === raw.defaultAccountId && !item.archived)
      ? raw.defaultAccountId
      : fallbackAccount
  const lastCategoryId =
    typeof raw.lastCategoryId === 'string' && categories.some((item) => item.id === raw.lastCategoryId)
      ? raw.lastCategoryId
      : fallbackCategory
  return {
    baseCurrency: isCurrency(raw.baseCurrency) ? raw.baseCurrency : base.baseCurrency,
    defaultAccountId,
    lastCategoryId,
    lastCurrency: isCurrency(raw.lastCurrency) ? raw.lastCurrency : base.lastCurrency,
    rateUpdatedAt: isNumber(raw.rateUpdatedAt) ? raw.rateUpdatedAt : null
  }
}

export function normalizeTxns(raw: unknown): Txn[] {
  if (!Array.isArray(raw)) return []
  const list: Txn[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    const accountId = typeof item.accountId === 'string' ? item.accountId : ''
    const date = typeof item.date === 'string' ? item.date : ''
    if (!id || !accountId || !isIsoDate(date)) continue
    if (!isTxnType(item.type) || !isCurrency(item.currency)) continue
    if (!isNumber(item.amount) || item.amount <= 0) continue
    const currency = item.currency
    const amount = Math.round(item.amount)
    const rateToBase =
      isNumber(item.rateToBase) && item.rateToBase > 0
        ? item.rateToBase
        : currency === 'CNY'
          ? 1
          : 0
    const txn: Txn = {
      id,
      type: item.type,
      date,
      createdAt: isNumber(item.createdAt) ? item.createdAt : 0,
      amount,
      currency,
      accountId,
      categoryId: typeof item.categoryId === 'string' && item.categoryId ? item.categoryId : null,
      note: typeof item.note === 'string' ? item.note : '',
      tags: Array.isArray(item.tags) ? item.tags.filter((tag): tag is string => typeof tag === 'string') : [],
      rateToBase,
      baseAmount: isNumber(item.baseAmount) ? Math.round(item.baseAmount) : 0,
      reimbursable: Boolean(item.reimbursable),
      excludeFromStats: Boolean(item.excludeFromStats)
    }
    if (isNumber(item.rateToCny) && item.rateToCny > 0) txn.rateToCny = item.rateToCny
    if (txn.type === 'transfer') {
      const toAccountId = typeof item.toAccountId === 'string' ? item.toAccountId : ''
      if (!toAccountId) continue
      const toCurrency = isCurrency(item.toCurrency) ? item.toCurrency : currency
      const toAmount = isNumber(item.toAmount) && item.toAmount > 0 ? Math.round(item.toAmount) : amount
      txn.toAccountId = toAccountId
      txn.toCurrency = toCurrency
      txn.toAmount = toAmount
      txn.fxRate = isNumber(item.fxRate) && item.fxRate > 0 ? item.fxRate : toAmount / amount
    }
    list.push(txn)
  }
  return uniqueById(list)
}

/** 校验正式文件的整体结构，用于区分「空账本」与「结构损坏」 */
export function isStoredTxnsShape(value: unknown): value is StoredTxns | Txn[] {
  if (Array.isArray(value)) return true
  return isRecord(value) && Array.isArray(value.txns)
}

/** 校验元数据文件至少包含一个已知字段，避免把空对象当成有效数据 */
export function isMetaShape(value: unknown): boolean {
  if (!isRecord(value)) return false
  return ['schemaVersion', 'settings', 'accounts', 'categories', 'rates', 'ratesFetchedAt'].some(
    (key) => key in value
  )
}

export function normalizeStoredTxns(value: StoredTxns | Txn[]): { txns: Txn[]; dropped: number } {
  const raw = Array.isArray(value) ? value : value.txns
  const txns = normalizeTxns(raw)
  return { txns, dropped: Math.max(0, raw.length - txns.length) }
}

export function normalizeMeta(raw: unknown, fallback: Meta): Meta {
  if (!isRecord(raw)) return fallback
  const accounts = Array.isArray(raw.accounts) ? normalizeAccounts(raw.accounts) : fallback.accounts
  const categories = Array.isArray(raw.categories)
    ? normalizeCategories(raw.categories)
    : [...fallback.categories]
  // 旧账本没有大额标签，补上默认集合，保证大额录入有可选项
  if (!categories.some((item) => item.type === 'large')) {
    const startOrder = categories.reduce((max, item) => Math.max(max, item.order), -1) + 1
    categories.push(...defaultLargeCategories(startOrder))
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: normalizeSettings(raw.settings, accounts, categories),
    accounts,
    categories,
    rates: normalizeRates(raw.rates),
    ratesFetchedAt: isNumber(raw.ratesFetchedAt) ? raw.ratesFetchedAt : null
  }
}

const DANGLE_SAMPLE_LIMIT = 5

export interface BackupValidationResult {
  /** 为 true 表示未发现任何问题（issues 为空） */
  ok: boolean
  /** 可直接展示给用户的中文问题列表，按检查顺序排列 */
  issues: string[]
  /** meta 缺少 accounts 字段/非数组，或归一化后为空 */
  missingAccounts: boolean
  /** meta 缺少 categories 字段/非数组，或归一化后为空 */
  missingCategories: boolean
  /** 流水引用了 meta 中不存在的账户 id；count 为引用次数，samples 为去重样例（最多 5 个） */
  danglingAccountIds: { count: number; samples: string[] }
  /** 流水引用了 meta 中不存在的分类 id；count 为引用次数，samples 为去重样例（最多 5 个） */
  danglingCategoryIds: { count: number; samples: string[] }
  /** 归一化时被丢弃（无效或重复）的常规流水条数 */
  droppedTxns: number
  /** 归一化时被丢弃（无效或重复）的大额流水条数 */
  droppedLargeTxns: number
  /** 归一化后的条目数（按导入路径实际会写入的数据统计） */
  counts: { accounts: number; categories: number; txns: number; largeTxns: number }
}

/**
 * 整库导入的完整性校验（只供 importBackup 调用；load 路径必须继续使用宽松归一化，不要调用本函数）。
 * 入参：整库备份 JSON 解析后的原始对象（未经 normalizeMeta / normalizeTxns 处理）。
 * 行为：按导入路径相同的规则归一化 meta / txns / largeTxns，并检查：
 *   1. meta 缺失 accounts 或 categories 字段，或对应数组归一化后为空；
 *   2. 归一化后的流水（含 largeTxns）引用了 meta 中不存在的 accountId / toAccountId / categoryId；
 *   3. 归一化过程中被丢弃（无效或重复）的流水条数，txns 与 largeTxns 分开统计。
 * 返回：BackupValidationResult；ok 为 true 表示没有任何上述问题。
 *   调用方可用 ok 决定是否拦截导入，或把 issues 作为警告展示给用户确认。
 * 不修改入参，不抛异常。
 */
export function validateBackupIntegrity(raw: unknown): BackupValidationResult {
  const issues: string[] = []
  if (!isRecord(raw)) {
    issues.push('备份内容不是 JSON 对象')
  }
  const record = isRecord(raw) ? raw : {}

  const hasTxnsArray = Array.isArray(record.txns)
  if (!hasTxnsArray) issues.push('缺少 txns 数组')

  const rawMeta = record.meta
  const metaRecord = isRecord(rawMeta) ? rawMeta : null
  if (!metaRecord) issues.push('缺少 meta 对象')

  const meta = normalizeMeta(rawMeta, defaultMeta())
  const normalizedAccounts =
    metaRecord && Array.isArray(metaRecord.accounts) ? normalizeAccounts(metaRecord.accounts) : null
  const normalizedCategories =
    metaRecord && Array.isArray(metaRecord.categories) ? normalizeCategories(metaRecord.categories) : null

  const missingAccounts = normalizedAccounts === null || normalizedAccounts.length === 0
  const missingCategories = normalizedCategories === null || normalizedCategories.length === 0
  if (metaRecord) {
    if (normalizedAccounts === null) issues.push('meta 缺少有效的 accounts 数组')
    else if (normalizedAccounts.length === 0) issues.push('meta.accounts 归一化后为空')
    if (normalizedCategories === null) issues.push('meta 缺少有效的 categories 数组')
    else if (normalizedCategories.length === 0) issues.push('meta.categories 归一化后为空')
  }

  const rawTxns = hasTxnsArray ? (record.txns as unknown[]) : []
  const txns = hasTxnsArray ? normalizeTxns(rawTxns) : []
  const droppedTxns = Math.max(0, rawTxns.length - txns.length)
  if (droppedTxns > 0) issues.push(`有 ${droppedTxns} 条常规流水无效或重复，导入时会被丢弃`)

  const rawLarge = record.largeTxns
  let largeTxns: Txn[] = []
  if (Array.isArray(rawLarge)) {
    largeTxns = normalizeTxns(rawLarge)
  } else if (rawLarge !== undefined) {
    issues.push('largeTxns 字段不是数组，已按空集合处理')
  }
  const droppedLargeTxns = Array.isArray(rawLarge) ? Math.max(0, rawLarge.length - largeTxns.length) : 0
  if (droppedLargeTxns > 0) {
    issues.push(`有 ${droppedLargeTxns} 条大额流水无效或重复，导入时会被丢弃`)
  }

  const accountIds = new Set(meta.accounts.map((item) => item.id))
  const categoryIds = new Set(meta.categories.map((item) => item.id))
  let danglingAccountCount = 0
  let danglingCategoryCount = 0
  const accountSamples: string[] = []
  const categorySamples: string[] = []
  const seenAccounts = new Set<string>()
  const seenCategories = new Set<string>()

  for (const txn of [...txns, ...largeTxns]) {
    const accountRefs = txn.toAccountId ? [txn.accountId, txn.toAccountId] : [txn.accountId]
    for (const ref of accountRefs) {
      if (accountIds.has(ref)) continue
      danglingAccountCount += 1
      if (!seenAccounts.has(ref) && accountSamples.length < DANGLE_SAMPLE_LIMIT) {
        seenAccounts.add(ref)
        accountSamples.push(ref)
      }
    }
    if (txn.categoryId && !categoryIds.has(txn.categoryId)) {
      danglingCategoryCount += 1
      if (!seenCategories.has(txn.categoryId) && categorySamples.length < DANGLE_SAMPLE_LIMIT) {
        seenCategories.add(txn.categoryId)
        categorySamples.push(txn.categoryId)
      }
    }
  }

  if (danglingAccountCount > 0) {
    issues.push(
      `${danglingAccountCount} 处流水引用的账户在 meta 中不存在：${accountSamples.join('、')}`
    )
  }
  if (danglingCategoryCount > 0) {
    issues.push(
      `${danglingCategoryCount} 处流水引用的分类在 meta 中不存在：${categorySamples.join('、')}`
    )
  }

  return {
    ok: issues.length === 0,
    issues,
    missingAccounts,
    missingCategories,
    danglingAccountIds: { count: danglingAccountCount, samples: accountSamples },
    danglingCategoryIds: { count: danglingCategoryCount, samples: categorySamples },
    droppedTxns,
    droppedLargeTxns,
    counts: {
      accounts: meta.accounts.length,
      categories: meta.categories.length,
      txns: txns.length,
      largeTxns: largeTxns.length
    }
  }
}
