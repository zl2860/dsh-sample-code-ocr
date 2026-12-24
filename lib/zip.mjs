import zlib from 'node:zlib'

/**
 * Minimal ZIP central-directory reader. It deliberately supports only the
 * single-disk, stored/deflated archives used by Categorizer exports instead of
 * shelling out to an unpacker that may mishandle UTF-8 or traversal paths.
 */
export function readZip(buffer) {
  const eocd = findEndOfCentralDirectory(buffer)
  const eocdFields = readEndOfCentralDirectory(buffer, eocd)
  let count = eocdFields.entriesOnDisk
  let centralSize = eocdFields.centralSize
  let centralOffset = eocdFields.centralOffset

  if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    const zip64 = readZip64EndOfCentralDirectory(buffer, eocd)
    count = zip64.entriesOnDisk
    centralSize = zip64.centralSize
    centralOffset = zip64.centralOffset
  }
  if (eocdFields.diskNumber !== 0 || eocdFields.centralDisk !== 0) {
    throw new Error('多磁盘 ZIP 暂不支持')
  }
  if (!Number.isSafeInteger(count) || !Number.isSafeInteger(centralSize) || !Number.isSafeInteger(centralOffset)) {
    throw new Error('ZIP 中央目录过大，超出当前实现范围')
  }
  if (centralOffset + centralSize > buffer.length) {
    throw new Error('ZIP 中央目录越界，文件可能已损坏')
  }

  const entries = []
  let cursor = centralOffset
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('ZIP 中央目录损坏')
    }
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const crc32 = buffer.readUInt32LE(cursor + 16)
    let compressedSize = buffer.readUInt32LE(cursor + 20)
    let uncompressedSize = buffer.readUInt32LE(cursor + 24)
    const nameLength = buffer.readUInt16LE(cursor + 28)
    const extraLength = buffer.readUInt16LE(cursor + 30)
    const commentLength = buffer.readUInt16LE(cursor + 32)
    let localHeaderOffset = buffer.readUInt32LE(cursor + 42)
    const nameBytes = buffer.subarray(cursor + 46, cursor + 46 + nameLength)
    const extra = buffer.subarray(cursor + 46 + nameLength, cursor + 46 + nameLength + extraLength)
    const name = decodeName(nameBytes, (flags & 0x800) !== 0)

    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      const zip64 = readZip64Extra(extra, compressedSize, uncompressedSize, localHeaderOffset)
      compressedSize = zip64.compressedSize
      uncompressedSize = zip64.uncompressedSize
      localHeaderOffset = zip64.localHeaderOffset
    }
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error(`ZIP64 条目缺少必要字段：${name}`)
    }

    entries.push({
      name,
      flags,
      method,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      isDirectory: name.endsWith('/'),
    })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function findEndOfCentralDirectory(buffer) {
  const minimum = Math.max(0, buffer.length - 65557)
  for (let offset = buffer.length - 22; offset >= minimum; offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset
  }
  throw new Error('不是有效的 ZIP 文件（找不到中央目录结尾）')
}

function readEndOfCentralDirectory(buffer, offset) {
  if (offset + 22 > buffer.length) throw new Error('ZIP 结尾记录不完整')
  return {
    diskNumber: buffer.readUInt16LE(offset + 4),
    centralDisk: buffer.readUInt16LE(offset + 6),
    entriesOnDisk: buffer.readUInt16LE(offset + 8),
    entriesTotal: buffer.readUInt16LE(offset + 10),
    centralSize: buffer.readUInt32LE(offset + 12),
    centralOffset: buffer.readUInt32LE(offset + 16),
  }
}

function readZip64EndOfCentralDirectory(buffer, eocdOffset) {
  const locatorOffset = eocdOffset - 20
  if (locatorOffset < 0 || buffer.readUInt32LE(locatorOffset) !== 0x07064b50) {
    throw new Error('ZIP64 结尾定位器缺失')
  }
  const zip64Offset = toSafeNumber(buffer.readBigUInt64LE(locatorOffset + 8), 'ZIP64 中央目录偏移')
  if (zip64Offset + 56 > buffer.length || buffer.readUInt32LE(zip64Offset) !== 0x06064b50) {
    throw new Error('ZIP64 中央目录结尾损坏')
  }
  return {
    entriesOnDisk: toSafeNumber(buffer.readBigUInt64LE(zip64Offset + 32), 'ZIP64 条目数'),
    centralSize: toSafeNumber(buffer.readBigUInt64LE(zip64Offset + 40), 'ZIP64 中央目录大小'),
    centralOffset: toSafeNumber(buffer.readBigUInt64LE(zip64Offset + 48), 'ZIP64 中央目录偏移'),
  }
}

function readZip64Extra(extra, compressedSize, uncompressedSize, localHeaderOffset) {
  let cursor = 0
  while (cursor + 4 <= extra.length) {
    const id = extra.readUInt16LE(cursor)
    const size = extra.readUInt16LE(cursor + 2)
    const bodyStart = cursor + 4
    const bodyEnd = bodyStart + size
    if (bodyEnd > extra.length) break
    if (id === 0x0001) {
      let body = bodyStart
      let uncompressed = uncompressedSize
      let compressed = compressedSize
      let local = localHeaderOffset
      if (uncompressedSize === 0xffffffff) {
        if (body + 8 > bodyEnd) throw new Error('ZIP64 扩展字段不完整')
        uncompressed = toSafeNumber(extra.readBigUInt64LE(body), 'ZIP64 未压缩大小')
        body += 8
      }
      if (compressedSize === 0xffffffff) {
        if (body + 8 > bodyEnd) throw new Error('ZIP64 扩展字段不完整')
        compressed = toSafeNumber(extra.readBigUInt64LE(body), 'ZIP64 压缩大小')
        body += 8
      }
      if (localHeaderOffset === 0xffffffff) {
        if (body + 8 > bodyEnd) throw new Error('ZIP64 扩展字段不完整')
        local = toSafeNumber(extra.readBigUInt64LE(body), 'ZIP64 本地文件头偏移')
        body += 8
      }
      return { compressedSize: compressed, uncompressedSize: uncompressed, localHeaderOffset: local }
    }
    cursor = bodyEnd
  }
  return { compressedSize, uncompressedSize, localHeaderOffset }
}

function toSafeNumber(value, label) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label}超出安全整数范围`)
  return Number(value)
}

function decodeName(bytes, utf8) {
  if (utf8) return bytes.toString('utf8')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return bytes.toString('latin1')
  }
}

/**
 * Read one entry's uncompressed bytes.
 */
export function readZipEntry(buffer, entries, name) {
  const entry = entries.find(item => item.name === name)
  if (!entry) return undefined
  return readZipEntryBytes(buffer, entry)
}

export function readZipEntryBytes(buffer, entry) {
  if (entry.isDirectory) return Buffer.alloc(0)
  if (entry.localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50) {
    throw new Error(`ZIP 本地文件头损坏：${entry.name}`)
  }
  const nameLength = buffer.readUInt16LE(entry.localHeaderOffset + 26)
  const extraLength = buffer.readUInt16LE(entry.localHeaderOffset + 28)
  const dataStart = entry.localHeaderOffset + 30 + nameLength + extraLength
  const dataEnd = dataStart + entry.compressedSize
  if (dataEnd > buffer.length) throw new Error(`ZIP 条目越界：${entry.name}`)
  const compressed = buffer.subarray(dataStart, dataEnd)
  let data
  if (entry.method === 0) data = Buffer.from(compressed)
  else if (entry.method === 8) data = zlib.inflateRawSync(compressed)
  else throw new Error(`不支持的 ZIP 压缩方式 ${entry.method}：${entry.name}`)
  if (data.length !== entry.uncompressedSize) {
    throw new Error(`ZIP 条目解压后大小不一致：${entry.name}`)
  }
  return data
}

/**
 * Normalize an archive entry path and refuse absolute paths and traversal.
 */
export function safeRelativePath(name) {
  if (typeof name !== 'string' || name.length === 0 || name.includes('\0')) throw new Error('ZIP 条目名无效')
  const normalized = name.replaceAll('\\', '/')
  if (normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)) throw new Error(`ZIP 条目为绝对路径：${name}`)
  const parts = normalized.split('/').filter(part => part !== '' && part !== '.')
  if (parts.length === 0) throw new Error(`ZIP 条目路径为空：${name}`)
  if (parts.some(part => part === '..')) throw new Error(`ZIP 条目包含路径穿越：${name}`)
  return parts.join('/')
}
