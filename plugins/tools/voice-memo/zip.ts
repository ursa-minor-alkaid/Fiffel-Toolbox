/**
 * 极简 store-only zip 打包器：本地文件头 + 中央目录 + EOCD，不压缩，不依赖第三方库。
 * 文件名按 UTF-8 写入并设置通用标志位 bit 11，归档内路径统一用 / 分隔。
 */

export interface ZipEntry {
  /** 归档内路径；目录条目以 / 结尾 */
  path: string
  data: Uint8Array
}

export function encodeUtf8(text: string): Uint8Array {
  const bytes: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    const code = text.codePointAt(index) as number
    if (code > 0xffff) index += 1
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    }
  }
  return Uint8Array.from(bytes)
}

let crcTable: Uint32Array | null = null

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let index = 0; index < 256; index += 1) {
      let current = index
      for (let bit = 0; bit < 8; bit += 1) {
        current = current & 1 ? 0xedb88320 ^ (current >>> 1) : current >>> 1
      }
      crcTable[index] = current >>> 0
    }
  }
  const table = crcTable
  let crc = 0xffffffff
  for (let index = 0; index < bytes.length; index += 1) {
    crc = (table[(crc ^ bytes[index]) & 0xff] as number) ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return { time: time & 0xffff, date: day & 0xffff }
}

export function buildZip(entries: ZipEntry[], when = new Date()): Uint8Array {
  const stamp = dosDateTime(when)
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const archivePath = entry.path.split('\\').join('/')
    const isDirectory = archivePath.endsWith('/')
    const nameBytes = encodeUtf8(archivePath)
    const data = isDirectory ? new Uint8Array(0) : entry.data
    const crc = crc32(data)
    const flags = 0x0800
    const version = 20
    const method = 0

    const local = new Uint8Array(30 + nameBytes.length + data.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, version, true)
    localView.setUint16(6, flags, true)
    localView.setUint16(8, method, true)
    localView.setUint16(10, stamp.time, true)
    localView.setUint16(12, stamp.date, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, data.length, true)
    localView.setUint32(22, data.length, true)
    localView.setUint16(26, nameBytes.length, true)
    localView.setUint16(28, 0, true)
    local.set(nameBytes, 30)
    local.set(data, 30 + nameBytes.length)

    const central = new Uint8Array(46 + nameBytes.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, version, true)
    centralView.setUint16(6, version, true)
    centralView.setUint16(8, flags, true)
    centralView.setUint16(10, method, true)
    centralView.setUint16(12, stamp.time, true)
    centralView.setUint16(14, stamp.date, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, data.length, true)
    centralView.setUint32(24, data.length, true)
    centralView.setUint16(28, nameBytes.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, isDirectory ? 0x10 : 0, true)
    centralView.setUint32(42, offset, true)
    central.set(nameBytes, 46)

    localParts.push(local)
    centralParts.push(central)
    offset += local.length
  }

  const centralOffset = offset
  let centralSize = 0
  for (const part of centralParts) centralSize += part.length

  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(4, 0, true)
  endView.setUint16(6, 0, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, centralOffset, true)
  endView.setUint16(20, 0, true)

  const result = new Uint8Array(centralOffset + centralSize + end.length)
  let cursor = 0
  for (const part of localParts) {
    result.set(part, cursor)
    cursor += part.length
  }
  for (const part of centralParts) {
    result.set(part, cursor)
    cursor += part.length
  }
  result.set(end, cursor)
  return result
}
