import { parseCsvObjects } from './csv.mjs'
import { readZipEntry } from './zip.mjs'

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif'])
const UNSUPPORTED_IMAGE_EXTENSIONS = new Set(['.heic', '.heif', '.tif', '.tiff', '.bmp'])

export function isImagePath(name) {
  const dot = name.lastIndexOf('.')
  return dot >= 0 && IMAGE_EXTENSIONS.has(name.slice(dot).toLowerCase())
}

export function isUnsupportedImagePath(name) {
  const dot = name.lastIndexOf('.')
  return dot >= 0 && UNSUPPORTED_IMAGE_EXTENSIONS.has(name.slice(dot).toLowerCase())
}

function parseJson(bytes, name) {
  if (!bytes) return undefined
  try {
    return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new Error(`${name} 不是有效 JSON：${error.message}`)
  }
}

export function readCategorizerMetadata(buffer, entries) {
  const manifest = parseJson(readZipEntry(buffer, entries, 'manifest.json'), 'manifest.json')
  const records = parseJson(readZipEntry(buffer, entries, 'records.json'), 'records.json')
  const samplesBytes = readZipEntry(buffer, entries, 'samples.csv')
  const samplesCsv = samplesBytes ? parseCsvObjects(samplesBytes.toString('utf8')) : undefined
  return { manifest, records, samplesCsv }
}

function normalizeBoxName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

function boxNamesFor(path, explicitName) {
  const names = new Set()
  const add = (value) => {
    if (typeof value !== 'string' || value.trim() === '') return
    const normalized = normalizeBoxName(value)
    names.add(normalized)
    const stripped = normalized.replace(/^\d+_/, '')
    if (stripped !== normalized) names.add(stripped)
  }
  add(explicitName)
  const parts = String(path).split('/')
  for (let index = 0; index < parts.length - 1; index++) {
    if (parts[index] === 'photos' || parts[index] === '照片') {
      if (parts[index + 1] && parts[index + 1] !== '_history') add(parts[index + 1])
    }
  }
  return names
}

function slotFromFilename(path) {
  const base = path.split('/').at(-1) ?? ''
  const match = /^([A-Za-z]{1,3}\d{1,4})_/.exec(base)
  return match?.[1] ?? ''
}

function columnLabel(index) {
  let value = index + 1
  let label = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    label = String.fromCharCode(65 + remainder) + label
    value = Math.floor((value - 1) / 26)
  }
  return label
}

export function computedSlotLabel(slot, rows, columns) {
  if (!Number.isInteger(slot) || !Number.isInteger(rows) || !Number.isInteger(columns)
    || rows < 1 || columns < 1 || slot < 0 || slot >= rows * columns) return ''
  // Categorizer grid slots are column-major: slot 1 in a 9x9 box is A2.
  const row = slot % rows
  const col = Math.floor(slot / rows)
  return `${columnLabel(col)}${row + 1}`
}

function csvRecord(row) {
  return {
    id: row['样本ID'] || row['样本id'] || row['id'] || '',
    label: row['格位'] || row['Slot'] || '',
    slotText: row['格位序号（从0开始）'] || row['格位序号'] || '',
    boxName: row['盒名称'] || row['盒名'] || '',
    code: row['样本编号'] || row['样本编码'] || row['code'] || '',
    source: row['录入方式'] || row['来源'] || '',
    operator: row['操作人'] || '',
    photoPath: row['图片相对路径'] || row['图片路径'] || '',
  }
}

function csvIndex(samplesCsv) {
  const byId = new Map()
  const byPath = new Map()
  if (!Array.isArray(samplesCsv)) return { byId, byPath }
  for (const row of samplesCsv) {
    const record = csvRecord(row)
    if (record.id) byId.set(record.id, record)
    if (record.photoPath) byPath.set(record.photoPath, record)
  }
  return { byId, byPath }
}

/**
 * Build the ordered image list for one archive. Works for both the iOS/macOS
 * and Android exports (same manifest format) and falls back to photo scanning
 * for exports that predate manifest.json.
 */
export function buildImageCatalog({ buffer, entries, manifest, records, samplesCsv, boxesFilter, includeHistory }) {
  const samples = Array.isArray(records?.samples) ? records.samples : []
  const boxes = Array.isArray(records?.boxes) ? records.boxes : []
  const sampleById = new Map(samples.map(sample => [sample.id, sample]))
  const sampleByPhotoPath = new Map(samples.filter(sample => sample.photoPath).map(sample => [sample.photoPath, sample]))
  const boxById = new Map(boxes.map(box => [box.id, box]))
  const csv = csvIndex(samplesCsv)
  const wantedBoxes = Array.isArray(boxesFilter) && boxesFilter.length > 0
    ? new Set(boxesFilter.map(normalizeBoxName))
    : undefined
  const availableBoxNames = new Set()
  for (const box of boxes) {
    if (box?.name) availableBoxNames.add(box.name)
  }
  const boxKnownCodes = {}
  const addKnownCode = (boxName, code) => {
    if (!boxName || !code) return
    if (!boxKnownCodes[boxName]) boxKnownCodes[boxName] = []
    boxKnownCodes[boxName].push(String(code))
  }
  for (const sample of samples) {
    if (!sample?.code || !sample.boxId) continue
    addKnownCode(boxById.get(sample.boxId)?.name, sample.code)
  }
  for (const record of csv.byId.values()) {
    addKnownCode(record.boxName, record.code)
  }
  for (const boxName of Object.keys(boxKnownCodes)) {
    boxKnownCodes[boxName] = [...new Set(boxKnownCodes[boxName])]
  }

  let rawImages = []
  if (Array.isArray(manifest?.images)) {
    rawImages = manifest.images.map(image => ({ ...image, fromManifest: true }))
  } else {
    rawImages = entries.filter(entry => !entry.isDirectory && isImagePath(entry.name)).map(entry => ({
      path: entry.name,
      current: !entry.name.split('/').includes('_history'),
      fromManifest: false,
    }))
  }

  const images = []
  for (const raw of rawImages) {
    const path = String(raw.path ?? '')
    if (!path || !isImagePath(path)) continue
    if (raw.current === false && !includeHistory) continue
    if (!includeHistory && path.split('/').includes('_history')) continue

    const sample = (raw.sampleId ? sampleById.get(raw.sampleId) : undefined)
      ?? sampleByPhotoPath.get(path)
    const box = sample?.boxId ? boxById.get(sample.boxId) : undefined
    const csvRecord = (raw.sampleId ? csv.byId.get(raw.sampleId) : undefined)
      ?? csv.byPath.get(path)
    const explicitBoxName = box?.name || raw.boxName || csvRecord?.boxName
    const candidateBoxNames = boxNamesFor(path, explicitBoxName)
    for (const name of candidateBoxNames) availableBoxNames.add(name)
    if (wantedBoxes && ![...candidateBoxNames].some(name => wantedBoxes.has(name))) continue

    const slotLabel = String(
      csvRecord?.label
      || sample?.slotLabel
      || sample?.gridLabel
      || slotFromFilename(path)
      || computedSlotLabel(sample?.slot, box?.rows, box?.cols)
      || '',
    )
    const slotIndex = Number.isInteger(sample?.slot)
      ? sample.slot
      : (csvRecord?.slotText !== undefined && csvRecord.slotText !== ''
          ? Number(csvRecord.slotText)
          : undefined)
    const boxName = explicitBoxName || (() => {
      const parts = path.split('/')
      const photosIndex = parts.indexOf('photos')
      const folder = photosIndex >= 0 ? parts[photosIndex + 1] : parts[0]
      return folder && folder !== '_history' ? folder.replace(/^\d+_/, '') : ''
    })()
    if (boxName) availableBoxNames.add(boxName)

    images.push({
      path,
      sampleId: sample?.id ?? raw.sampleId ?? csvRecord?.id ?? '',
      boxId: box?.id ?? sample?.boxId ?? '',
      boxName,
      slotLabel,
      slotIndex,
      boxCoordinate: [boxName, slotLabel].filter(Boolean).join('/'),
      recordCode: sample?.code ?? (csvRecord?.code || null),
      source: sample?.source ?? csvRecord?.source ?? '',
      operator: sample?.operator ?? csvRecord?.operator ?? '',
      current: raw.current !== false,
      imageKey: raw.imageKey ?? '',
      hasManifest: raw.fromManifest === true,
      width: Number.isFinite(sample?.image?.width) ? sample.image.width : undefined,
      height: Number.isFinite(sample?.image?.height) ? sample.image.height : undefined,
    })
  }

  // Preserve archive/box/slot order while making the output stable.
  images.sort((a, b) => {
    const boxCompare = String(a.boxName).localeCompare(String(b.boxName), 'zh-Hans-CN', { numeric: true })
    if (boxCompare !== 0) return boxCompare
    const slotCompare = slotOrder(a) - slotOrder(b)
    if (slotCompare !== 0) return slotCompare
    return a.path.localeCompare(b.path, 'zh-Hans-CN', { numeric: true })
  })

  return {
    images,
    boxNames: [...new Set([...availableBoxNames].map(name => name.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
    boxKnownCodes,
    boxesFilter,
  }
}

function slotOrder(image) {
  if (Number.isInteger(image.slotIndex)) return image.slotIndex
  const match = /^([A-Za-z]+)(\d+)$/.exec(image.slotLabel)
  if (!match) return Number.MAX_SAFE_INTEGER
  const column = match[1].toUpperCase().split('').reduce((sum, char) => sum * 26 + (char.charCodeAt(0) - 64), 0) - 1
  return Number(match[2]) * 1000 + column
}
