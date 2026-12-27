import fsp from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'

import { codeCandidates } from './candidates.mjs'
import { buildImageCatalog, isUnsupportedImagePath, readCategorizerMetadata } from './categorizer.mjs'
import { parseCsv, parseCsvObjects, stringifyCsv } from './csv.mjs'
import { prepareImageVariants } from './images.mjs'
import { addUsage, callVisionModel, emptyUsage, resolveVisionTarget } from './model.mjs'
import { readZip, readZipEntryBytes, safeRelativePath } from './zip.mjs'

const MAIN_HEADERS = [
  '压缩包',
  '盒子坐标',
  '识别编号',
  '候选值',
  '候选数',
  '识别状态',
  '识别可信度',
  '原记录编号',
  '记录核对',
  '盒名称',
  '格位',
  '样本ID',
  '格位序号',
  '录入方式',
  '图片路径',
  '图片宽',
  '图片高',
  '识别旋转角度(顺时针)',
  '识别引擎',
  '备注',
  '人工处理',
  '人工处理时间',
  '修改过',
]

const DETAIL_HEADERS = [
  '压缩包',
  '盒子坐标',
  '图片路径',
  '模型原始回答',
  '模型编号',
  '模型备选',
  '候选值',
  '旋转角度',
  '识别状态',
  '识别可信度',
  '输入token',
  '输出token',
  '第二遍模型回答',
  '第二遍模型编号',
  '第二遍模型备选',
  '第二遍旋转角度',
  '第二遍输入token',
  '第二遍输出token',
  '模型',
]

const CONFIDENCE_LABELS = { high: '高', medium: '中', low: '低' }
const KNOWN_CODE_LIMIT = 24
const MODEL_CONCURRENCY = 2

function fail(message) {
  throw new Error(message)
}

function imageEntryMap(entries) {
  const map = new Map()
  for (const entry of entries) {
    if (entry.isDirectory) continue
    try {
      map.set(safeRelativePath(entry.name), entry)
    } catch {
      // Invalid archive paths are reported only if an image needs them.
    }
    map.set(entry.name, entry)
  }
  return map
}

function extractImageBytes(buffer, byName, image, warnings) {
  let entry
  try {
    entry = byName.get(safeRelativePath(image.path)) ?? byName.get(image.path)
  } catch (error) {
    warnings.push(`已跳过不安全的图片路径 ${image.path}：${error.message}`)
    return undefined
  }
  if (!entry) {
    warnings.push(`压缩包内找不到图片：${image.path}`)
    return undefined
  }
  try {
    return readZipEntryBytes(buffer, entry)
  } catch (error) {
    warnings.push(`图片解压失败 ${image.path}：${error.message}`)
    return undefined
  }
}

function promptFor(task, prepared, knownCodes) {
  const ownRecord = String(task.image.recordCode ?? '').trim()
  const references = [...new Set(knownCodes
    .map(value => String(value).trim())
    .filter(value => value !== '' && value.toUpperCase() !== ownRecord.toUpperCase()))]
    .slice(0, KNOWN_CODE_LIMIT)
  const lines = [
    '你是一个样本管标签识别器。',
    '请只读取图片中被手拿着的那支管子上的手写编号，不要读背景里其他管子的标签。',
    prepared.cropped
      ? '下面四张图是同一张标签裁剪图，依次顺时针旋转 0、90、180、270 度。只有其中一个方向适合阅读。请先找出文字方向正常的那张，再从左到右读取。'
      : '这张图没有预先裁切或旋转。请读取目标标签；如果文字方向倒置，请按你能正确读出的方向读取。',
    '编号可能由数字和字母组成，很多以 LQ 开头，例如 LQ1989126、LQ19960601、LQ2401518。字母也可能是其他前缀。',
    references.length > 0
      ? `同盒已有编号（仅作格式参考，不要照抄）：${references.join('、')}。`
      : '同盒暂无已有编号，请以标签上实际看到的字符为准。',
    '同盒编号只用于提示格式，不要强行添加或删除字符；必须报告你在标签上实际看到的编号。',
    '只返回一个 JSON 对象，不要 Markdown 代码块或其他文字：',
    '{"rotation":0,"code":"最可能编号","alternatives":["最多4个其他合理读数"],"confidence":"high|medium|low"}',
    'rotation 只能填 0、90、180、270，表示你选择的那张图的旋转角度。',
    '如果看不到目标标签，code 返回空字符串，alternatives 返回空数组，confidence 返回 low。',
  ]
  return lines.join('\n')
}

function verificationPromptFor(task, prepared, knownCodes, parsed, firstAnswer) {
  const ownRecord = String(task.image.recordCode ?? '').trim()
  const references = [...new Set(knownCodes
    .map(value => String(value).trim())
    .filter(value => value !== '' && value.toUpperCase() !== ownRecord.toUpperCase()))]
    .slice(0, KNOWN_CODE_LIMIT)
  const firstPrimary = firstAnswer.primary || '未识别'
  const firstCandidates = firstAnswer.candidates.length > 0
    ? firstAnswer.candidates.slice(0, 6).join('、')
    : '无'
  const lines = [
    '这是对同一条标签的第二次独立核对。',
    prepared.cropped
      ? '下面四张图是同一张标签裁剪图，依次顺时针旋转 0、90、180、270 度。只有其中一个方向适合阅读。请重新找出文字方向正常的那张，再从左到右逐字读取。'
      : '这张图没有预先裁切或旋转。请重新读取目标标签；如果文字方向倒置，请按你能正确读出的方向读取。',
    '请只读取被手拿着的那支管子上的手写编号，忽略背景里其他管子的标签。',
    `第一遍首选：${firstPrimary}；第一遍候选：${firstCandidates}。`,
    '第一遍结果仅供参考，可能全部错误，不要盲从；必须以你这次在图中实际看到的字符为准。',
    '编号可能由数字和字母组成，很多以 LQ 开头，例如 LQ1989126、LQ19960601、LQ2401518。',
    references.length > 0
      ? `同盒已有编号（仅作格式参考，不要照抄）：${references.join('、')}。`
      : '同盒暂无已有编号。',
    '请特别区分 0/O、1/7、3/8、5/S、8/B、LQ/WB/LG 等易混字符，并逐位核对。',
    '只返回一个 JSON 对象，不要 Markdown 代码块或其他文字：',
    '{"rotation":0,"code":"最可能编号","alternatives":["最多4个其他合理读数"],"confidence":"high|medium|low"}',
    'rotation 只能填 0、90、180、270，表示你这次选择的那张图的旋转角度。',
    '如果看不到目标标签，code 返回空字符串，alternatives 返回空数组，confidence 返回 low。',
  ]
  return lines.join('\n')
}

function cleanedValue(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .toUpperCase()
}

function variantsOf(value) {
  const raw = String(value ?? '').trim()
  if (raw === '') return []
  return codeCandidates(raw).map(candidate => candidate.value)
}

function fallbackValue(value) {
  const cleaned = cleanedValue(value)
  return /^[A-Z0-9]{3,24}$/.test(cleaned) && /\d/.test(cleaned) ? cleaned : ''
}

function extractJsonObject(text) {
  const raw = String(text ?? '').trim()
  const fenced = /```(?:json|JSON)?\s*([\s\S]*?)```/.exec(raw)
  const candidate = fenced ? fenced[1].trim() : raw
  const first = candidate.indexOf('{')
  const last = candidate.lastIndexOf('}')
  if (first < 0 || last <= first) return undefined
  try {
    return JSON.parse(candidate.slice(first, last + 1))
  } catch {
    return undefined
  }
}

function fallbackCode(text) {
  const tokens = String(text ?? '').match(/[A-Za-z0-9]{6,24}/g) ?? []
  const withDigits = tokens.filter(token => /\d/.test(token))
  const ranked = withDigits
    .filter(token => !/^LQ$/i.test(token))
    .map(token => ({ token, score: (/^LQ\d/i.test(token) ? 2 : 1) + (token.length >= 8 && token.length <= 12 ? 1 : 0) }))
    .sort((a, b) => b.score - a.score)
  return ranked[0]?.token ?? ''
}

export function parseModelAnswer(text) {
  const raw = String(text ?? '')
  const value = extractJsonObject(raw)
  let parseFailed = false
  let code = ''
  let alternatives = []
  let confidence = 'low'
  let rotation = 0
  let rawForDetail = raw
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    code = typeof value.code === 'string' ? value.code : ''
    alternatives = Array.isArray(value.alternatives)
      ? value.alternatives.filter(item => typeof item === 'string')
      : []
    confidence = ['high', 'medium', 'low'].includes(String(value.confidence).toLowerCase())
      ? String(value.confidence).toLowerCase()
      : 'low'
    const rotationValue = Number(value.rotation)
    rotation = [0, 90, 180, 270].includes(rotationValue) ? rotationValue : 0
    if (typeof value.raw === 'string') rawForDetail = value.raw
  } else {
    parseFailed = true
    code = fallbackCode(raw)
    confidence = 'low'
  }
  return { code, alternatives, confidence, rotation, parseFailed, raw: rawForDetail }
}

export function answerCandidates(parsed, maxCandidates) {
  const primaryVariants = variantsOf(parsed.code)
  const primary = primaryVariants[0] ?? fallbackValue(parsed.code)
  const candidates = []
  const seen = new Set()
  const add = (value) => {
    if (!value || seen.has(value)) return
    seen.add(value)
    candidates.push(value)
  }
  add(primary)
  for (const variant of primaryVariants) add(variant)
  for (const alternative of parsed.alternatives) {
    for (const variant of variantsOf(alternative)) add(variant)
    if (variantsOf(alternative).length === 0) add(fallbackValue(alternative))
  }
  const significantAlternatives = []
  for (const alternative of parsed.alternatives) {
    const altVariants = variantsOf(alternative)
    const altFallback = fallbackValue(alternative)
    const allAlt = altVariants.length > 0 ? altVariants : (altFallback ? [altFallback] : [])
    if (allAlt.length === 0) continue
    const equivalent = allAlt.some(value => primaryVariants.includes(value) || value === primary)
      || primaryVariants.some(value => allAlt.includes(value))
    if (!equivalent) significantAlternatives.push(alternative)
  }
  return { primary, candidates: candidates.slice(0, maxCandidates), significantAlternatives, primaryAmbiguous: primaryVariants.length > 1 }
}

export function recordCheck(primary, recordCode) {
  if (recordCode === '') return '原记录为空'
  if (primary === '') return '未识别'
  return primary.toUpperCase() === recordCode.toUpperCase() ? '一致' : '不一致'
}

function usageNumbers(usage) {
  return {
    input: usage?.inputTokens ?? 0,
    output: usage?.outputTokens ?? 0,
  }
}

function archiveDisplayNames(archivePaths) {
  const baseCounts = new Map()
  for (const archivePath of archivePaths) {
    const base = path.basename(archivePath)
    baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1)
  }
  const names = new Map()
  const used = new Set()
  for (const archivePath of archivePaths) {
    const base = path.basename(archivePath)
    let name = base
    if ((baseCounts.get(base) ?? 0) > 1) {
      name = `${path.basename(path.dirname(archivePath))}/${base}`
      if (used.has(name)) name = archivePath
    }
    used.add(name)
    names.set(archivePath, name)
  }
  return names
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return results
}

function extensionForMediaType(mediaType) {
  if (mediaType === 'image/png') return '.png'
  if (mediaType === 'image/webp') return '.webp'
  if (mediaType === 'image/gif') return '.gif'
  return '.jpg'
}

async function saveWorkbenchImages(task, prepared) {
  if (!task.workbench?.dir) return undefined
  const index = task.workbench.prefix ?? String(task.workbench.index + 1).padStart(4, '0')
  const originalExt = path.extname(task.image.path) || '.jpg'
  const original = `originals/${index}${originalExt}`
  await fsp.mkdir(path.join(task.workbench.dir, 'originals'), { recursive: true })
  await fsp.mkdir(path.join(task.workbench.dir, 'crops'), { recursive: true })
  await fsp.writeFile(path.join(task.workbench.dir, original), task.bytes)
  const crops = []
  for (const variant of prepared.variants) {
    const ext = extensionForMediaType(variant.mediaType)
    const file = `crops/${index}-${variant.rotation}${ext}`
    await fsp.writeFile(path.join(task.workbench.dir, file), variant.data)
    crops.push({ rotation: variant.rotation, file })
  }
  if (prepared.variants[0]) {
    await fsp.writeFile(path.join(task.workbench.dir, 'live.jpg'), prepared.variants[0].data)
  }
  return { original, crops, primaryRotation: prepared.variants[0]?.rotation ?? 0 }
}

function statusFor(parsed, answer, duplicate) {
  if (answer.primary === '') return '未识别'
  return parsed.confidence === 'high'
    && !parsed.parseFailed
    && answer.significantAlternatives.length === 0
    && !answer.primaryAmbiguous
    && !duplicate
    ? '已识别'
    : '需复核'
}

function duplicateFor(primary, knownCodes, recordCode) {
  if (primary === '') return false
  return knownCodes.some(value => {
    const cleaned = String(value).trim().toUpperCase()
    return cleaned !== recordCode.toUpperCase() && cleaned === primary.toUpperCase()
  })
}

async function processTask(task, target, maxCandidates) {
  const { ctx, image, archiveName, knownCodes, signal } = task
  let prepared
  let workbenchImages
  try {
    prepared = prepareImageVariants(task.bytes, image.path)
    workbenchImages = await saveWorkbenchImages(task, prepared)
    const prompt = promptFor(task, prepared, knownCodes)
    const call = await callVisionModel(ctx, target, prepared.variants, prompt, { signal, maxTokens: 1200 })
    const parsed = parseModelAnswer(call.text)
    const firstAnswer = answerCandidates(parsed, 100)
    const recordCode = String(image.recordCode ?? '').trim()
    const firstDuplicate = duplicateFor(firstAnswer.primary, knownCodes, recordCode)
    const firstStatus = statusFor(parsed, firstAnswer, firstDuplicate)

    let secondCall
    let secondParsed
    let secondAnswer
    let secondError
    if (firstStatus !== '已识别') {
      try {
        const secondPrompt = verificationPromptFor(task, prepared, knownCodes, parsed, firstAnswer)
        secondCall = await callVisionModel(ctx, target, prepared.variants, secondPrompt, { signal, maxTokens: 1200 })
        secondParsed = parseModelAnswer(secondCall.text)
        secondAnswer = answerCandidates(secondParsed, 100)
      } catch (error) {
        if (signal?.aborted || error?.name === 'AbortError') throw error
        secondError = error.message || '第二遍核对失败'
      }
    }

    const usedSecondAsPrimary = firstAnswer.primary === '' && secondAnswer?.primary !== undefined && secondAnswer.primary !== ''
    const primary = firstAnswer.primary || secondAnswer?.primary || ''
    const primaryParsed = usedSecondAsPrimary ? secondParsed : parsed
    if (workbenchImages !== undefined) workbenchImages.primaryRotation = primaryParsed?.rotation ?? 0
    const duplicate = duplicateFor(primary, knownCodes, recordCode)
    const confidenceLabel = CONFIDENCE_LABELS[primaryParsed?.confidence] ?? '低'
    let status = '未识别'
    if (primary !== '') status = usedSecondAsPrimary ? '需复核' : firstStatus

    const allCandidates = []
    const seen = new Set()
    const addCandidate = (value) => {
      if (!value || seen.has(value)) return
      seen.add(value)
      allCandidates.push(value)
    }
    addCandidate(primary)
    for (const value of firstAnswer.candidates) addCandidate(value)
    for (const value of secondAnswer?.candidates ?? []) addCandidate(value)
    const candidates = allCandidates.slice(0, maxCandidates)

    const notes = []
    if (!prepared.cropped) notes.push('图片不是 JPEG，未裁切/旋转，请复核')
    if (primaryParsed?.parseFailed) notes.push('模型返回的格式不规范，已从文本提取编号，请复核')
    if (primary === '') notes.push('模型未找到目标标签')
    if (duplicate) notes.push('与同盒其他记录编号相同，请核对')
    if (usedSecondAsPrimary) notes.push('第一遍未识别，第二遍找到编号，请复核')
    if (secondParsed !== undefined && firstAnswer.primary !== '' && secondAnswer?.primary !== undefined
      && secondAnswer.primary !== '' && secondAnswer.primary !== firstAnswer.primary) {
      notes.push('两遍首选不一致，请复核')
    }
    if (secondError !== undefined) notes.push(`第二遍核对失败：${secondError}`)

    const width = prepared.sourceWidth ?? image.width ?? ''
    const height = prepared.sourceHeight ?? image.height ?? ''
    const totalUsage = addUsage(emptyUsage(), call.usage)
    if (secondCall !== undefined) addUsage(totalUsage, secondCall.usage)
    const row = {
      '压缩包': archiveName,
      '盒子坐标': image.boxCoordinate,
      '识别编号': primary,
      '候选值': candidates.join(' | '),
      '候选数': candidates.length,
      '识别状态': status,
      '识别可信度': confidenceLabel,
      '原记录编号': recordCode,
      '记录核对': recordCheck(primary, recordCode),
      '盒名称': image.boxName,
      '格位': image.slotLabel,
      '样本ID': image.sampleId,
      '格位序号': image.slotIndex ?? '',
      '录入方式': image.source,
      '图片路径': image.path,
      '图片宽': width,
      '图片高': height,
      '识别旋转角度(顺时针)': primaryParsed?.rotation ?? '',
      '识别引擎': `${target.provider}/${target.model}`,
      '备注': notes.join('；'),
      '人工处理': '',
      '人工处理时间': '',
      '修改过': '',
      '__workbench': workbenchImages,
    }
    const detail = {
      '压缩包': archiveName,
      '盒子坐标': image.boxCoordinate,
      '图片路径': image.path,
      '模型原始回答': parsed.raw,
      '模型编号': parsed.code,
      '模型备选': parsed.alternatives.join(' | '),
      '候选值': candidates.join(' | '),
      '旋转角度': parsed.rotation,
      '识别状态': status,
      '识别可信度': confidenceLabel,
      '输入token': usageNumbers(call.usage).input,
      '输出token': usageNumbers(call.usage).output,
      '第二遍模型回答': secondError !== undefined ? `失败：${secondError}` : (secondParsed?.raw ?? ''),
      '第二遍模型编号': secondParsed?.code ?? '',
      '第二遍模型备选': secondParsed?.alternatives.join(' | ') ?? '',
      '第二遍旋转角度': secondParsed?.rotation ?? '',
      '第二遍输入token': usageNumbers(secondCall?.usage).input,
      '第二遍输出token': usageNumbers(secondCall?.usage).output,
      '模型': `${target.provider}/${target.model}`,
    }
    return { row, detail, usage: totalUsage, error: undefined }
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error
    const recordCode = String(image.recordCode ?? '').trim()
    const message = error.message || '处理失败'
    const row = {
      '压缩包': archiveName,
      '盒子坐标': image.boxCoordinate,
      '识别编号': '',
      '候选值': '',
      '候选数': 0,
      '识别状态': '未识别',
      '识别可信度': '低',
      '原记录编号': recordCode,
      '记录核对': '未识别',
      '盒名称': image.boxName,
      '格位': image.slotLabel,
      '样本ID': image.sampleId,
      '格位序号': image.slotIndex ?? '',
      '录入方式': image.source,
      '图片路径': image.path,
      '图片宽': prepared?.sourceWidth ?? image.width ?? '',
      '图片高': prepared?.sourceHeight ?? image.height ?? '',
      '识别旋转角度(顺时针)': '',
      '识别引擎': `${target.provider}/${target.model}`,
      '备注': `处理失败：${message}`,
      '人工处理': '',
      '人工处理时间': '',
      '修改过': '',
      '__workbench': workbenchImages,
    }
    const detail = {
      '压缩包': archiveName,
      '盒子坐标': image.boxCoordinate,
      '图片路径': image.path,
      '模型原始回答': '',
      '模型编号': '',
      '模型备选': '',
      '候选值': '',
      '旋转角度': '',
      '识别状态': '未识别',
      '识别可信度': '低',
      '输入token': 0,
      '输出token': 0,
      '第二遍模型回答': '',
      '第二遍模型编号': '',
      '第二遍模型备选': '',
      '第二遍旋转角度': '',
      '第二遍输入token': 0,
      '第二遍输出token': 0,
      '模型': `${target.provider}/${target.model}`,
    }
    return { row, detail, usage: undefined, error: message }
  }
}

/**
 * Batch process Categorizer ZIPs with the current DSH vision model. No images
 * or local runtime dependencies are needed outside DSH.
 */
const CHECKPOINT_VERSION = 1

export function checkpointTaskKey(task) {
  return `${task.archiveName}\u0000${task.image.path}`
}

export function checkpointSignature({
  runId,
  archivePaths,
  archiveFingerprint,
  boxesFilter,
  includeHistory,
  includeUnrecognized,
  maxCandidates,
  includeDetails,
  outputPath,
  detailPath,
  taskKeys,
}) {
  return {
    runId: runId ?? '',
    archives: archiveFingerprint ?? archivePaths.map(item => path.basename(item)),
    boxes: [...boxesFilter],
    includeHistory,
    includeUnrecognized,
    maxCandidates,
    includeDetails,
    outputPath: outputPath ?? '',
    detailPath: detailPath ?? '',
    taskKeys,
  }
}

function sameSignature(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function checkpointMatches(checkpoint, signature) {
  return Boolean(
    checkpoint
    && checkpoint.version === CHECKPOINT_VERSION
    && checkpoint.completed
    && typeof checkpoint.completed === 'object'
    && sameSignature(checkpoint.signature, signature),
  )
}

export function libraryKeyFromRow(row) {
  const sampleId = String(row?.['样本ID'] ?? '').trim()
  if (sampleId) return `sid:${sampleId}`
  return `img:${String(row?.['盒名称'] ?? '')}\u0000${String(row?.['格位'] ?? '')}\u0000${String(row?.['图片路径'] ?? '')}`
}

export function libraryKeyFromTask(task) {
  const sampleId = String(task?.image?.sampleId ?? '').trim()
  if (sampleId) return `sid:${sampleId}`
  return `img:${String(task?.image?.boxName ?? '')}\u0000${String(task?.image?.slotLabel ?? '')}\u0000${String(task?.image?.path ?? '')}`
}

function sidecarRowKey(side) {
  const sampleId = String(side?.sampleId ?? '').trim()
  if (sampleId) return `sid:${sampleId}`
  return `img:${String(side?.boxName ?? '')}\u0000${String(side?.slot ?? '')}\u0000${String(side?.imagePath ?? '')}`
}

export function alignSidecarRows(rows, sidecarRows) {
  const byKey = new Map()
  const byIndex = new Map()
  for (const side of sidecarRows ?? []) {
    if (!side) continue
    byKey.set(sidecarRowKey(side), side)
    if (Number.isInteger(side.index)) byIndex.set(side.index, side)
  }
  return rows.map((row, index) => {
    const side = byKey.get(libraryKeyFromRow(row)) ?? byIndex.get(index) ?? {}
    return {
      ...side,
      index,
      archive: row['压缩包'] ?? side.archive ?? '',
      coordinate: row['盒子坐标'] ?? side.coordinate ?? '',
      imagePath: row['图片路径'] ?? side.imagePath ?? '',
      boxName: row['盒名称'] ?? side.boxName ?? '',
      slot: row['格位'] ?? side.slot ?? '',
      sampleId: row['样本ID'] ?? side.sampleId ?? '',
      original: side.original ?? '',
      crops: Array.isArray(side.crops) ? side.crops : [],
      primaryRotation: Number(side.primaryRotation ?? row['识别旋转角度(顺时针)']) || 0,
    }
  })
}

async function readCsvFile(file) {
  if (!file) return []
  try {
    return parseCsvObjects(await fsp.readFile(file, 'utf8'))
  } catch {
    return []
  }
}

async function readLibraryState({ workbenchDir, outputPath, detailPath }) {
  if (!outputPath) return undefined
  const rows = await readCsvFile(outputPath)
  if (rows.length === 0) return undefined
  let job
  try {
    job = JSON.parse(await fsp.readFile(path.join(workbenchDir, 'job.json'), 'utf8'))
  } catch {
    job = undefined
  }
  return {
    rows,
    details: detailPath ? await readCsvFile(detailPath) : [],
    sidecarRows: alignSidecarRows(rows, Array.isArray(job?.rows) ? job.rows : []),
    createdAt: job?.createdAt ?? '',
    warnings: Array.isArray(job?.warnings) ? job.warnings : [],
  }
}

async function writeLibraryState({ workbenchDir, outputPath, detailPath, includeDetails, state, warnings }) {
  await fsp.mkdir(workbenchDir, { recursive: true })
  const csv = stringifyCsv([
    MAIN_HEADERS,
    ...state.rows.map(row => MAIN_HEADERS.map(header => row[header] ?? '')),
  ])
  await fsp.writeFile(outputPath, csv, 'utf8')
  if (includeDetails && detailPath) {
    const details = stringifyCsv([
      DETAIL_HEADERS,
      ...(state.details ?? []).map(row => DETAIL_HEADERS.map(header => row[header] ?? '')),
    ])
    await fsp.writeFile(detailPath, details, 'utf8')
  }
  const job = {
    version: 1,
    id: 'library',
    createdAt: state.createdAt || new Date().toISOString(),
    mainCsv: outputPath,
    detailCsv: includeDetails ? (detailPath ?? '') : '',
    warnings: [...new Set([...(state.warnings ?? []), ...(warnings ?? [])])],
    rows: state.sidecarRows ?? [],
  }
  await fsp.writeFile(path.join(workbenchDir, 'job.json'), JSON.stringify(job, null, 2), 'utf8')
}

async function copySeedImages(sourceDir, targetDir, side, prefix) {
  const copyOne = async (relative) => {
    if (!relative) return ''
    const extension = path.extname(relative) || '.jpg'
    const directory = path.dirname(relative)
    const filename = `${prefix}-${path.basename(relative, extension)}${extension}`
    const targetRelative = directory && directory !== '.' ? path.join(directory, filename) : filename
    await fsp.mkdir(path.dirname(path.join(targetDir, targetRelative)), { recursive: true })
    await fsp.copyFile(path.join(sourceDir, relative), path.join(targetDir, targetRelative))
    return targetRelative
  }
  return {
    original: await copyOne(side.original),
    crops: await Promise.all((side.crops ?? []).map(async crop => ({ ...crop, file: await copyOne(crop.file) }))),
  }
}

async function seedLibraryFromRuns({ workbenchDir, outputPath, detailPath, includeDetails }) {
  const jobsRoot = path.dirname(workbenchDir)
  let entries
  try {
    entries = await fsp.readdir(jobsRoot, { withFileTypes: true })
  } catch {
    return undefined
  }
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'library') continue
    const dir = path.join(jobsRoot, entry.name)
    try {
      const job = JSON.parse(await fsp.readFile(path.join(dir, 'job.json'), 'utf8'))
      if (!job.mainCsv || !Array.isArray(job.rows) || job.rows.length === 0) continue
      candidates.push({ dir, job })
    } catch {
      // Old or partial job folders are ignored.
    }
  }
  if (candidates.length === 0) return undefined
  candidates.sort((left, right) => right.job.rows.length - left.job.rows.length)
  const base = candidates[0]
  const baseRows = await readCsvFile(base.job.mainCsv)
  if (baseRows.length === 0) return undefined
  await fsp.mkdir(workbenchDir, { recursive: true })
  for (const subdir of ['originals', 'crops']) {
    try {
      await fsp.cp(path.join(base.dir, subdir), path.join(workbenchDir, subdir), { recursive: true, force: true })
    } catch {
      // Rows without images remain usable.
    }
  }
  const rows = [...baseRows]
  const sidecarRows = alignSidecarRows(baseRows, base.job.rows)
  const byKey = new Map(rows.map(row => [libraryKeyFromRow(row), row]))
  let seedJobIndex = 0
  for (const candidate of candidates.slice(1)) {
    seedJobIndex += 1
    const otherRows = await readCsvFile(candidate.job.mainCsv)
    const otherSidecar = alignSidecarRows(otherRows, candidate.job.rows)
    const otherSideByKey = new Map(otherSidecar.map(side => [sidecarRowKey(side), side]))
    for (const other of otherRows) {
      const key = libraryKeyFromRow(other)
      const target = byKey.get(key)
      if (target) {
        if (other['人工处理'] && (!target['人工处理'] || String(other['人工处理时间'] ?? '') > String(target['人工处理时间'] ?? ''))) {
          target['识别编号'] = other['识别编号'] ?? target['识别编号']
          target['记录核对'] = other['记录核对'] ?? target['记录核对']
          target['人工处理'] = other['人工处理']
          target['人工处理时间'] = other['人工处理时间']
          if (other['修改过'] === '是') target['修改过'] = '是'
        }
        continue
      }
      rows.push(other)
      byKey.set(key, other)
      const sourceSide = otherSideByKey.get(key) ?? {}
      let copied = { original: '', crops: [] }
      try {
        copied = await copySeedImages(candidate.dir, workbenchDir, sourceSide, `seed-${seedJobIndex}-${rows.length}`)
      } catch {
        // Keep the row even when the old job's images are unavailable.
      }
      sidecarRows.push({
        ...sourceSide,
        index: rows.length - 1,
        archive: other['压缩包'] ?? sourceSide.archive ?? '',
        coordinate: other['盒子坐标'] ?? sourceSide.coordinate ?? '',
        imagePath: other['图片路径'] ?? sourceSide.imagePath ?? '',
        boxName: other['盒名称'] ?? sourceSide.boxName ?? '',
        slot: other['格位'] ?? sourceSide.slot ?? '',
        sampleId: other['样本ID'] ?? sourceSide.sampleId ?? '',
        original: copied.original,
        crops: copied.crops,
        primaryRotation: sourceSide.primaryRotation ?? (Number(other['识别旋转角度(顺时针)']) || 0),
      })
    }
  }
  let details = []
  if (includeDetails && detailPath) {
    details = await readCsvFile(base.job.detailCsv)
  }
  const state = {
    rows,
    details,
    sidecarRows,
    createdAt: base.job.createdAt ?? new Date().toISOString(),
    warnings: base.job.warnings ?? [],
  }
  await writeLibraryState({ workbenchDir, outputPath, detailPath, includeDetails, state, warnings: [] })
  return state
}

export async function processArchives(options) {
  const {
    ctx,
    agent,
    archivePaths,
    boxesFilter = [],
    includeHistory = false,
    includeUnrecognized = true,
    maxCandidates = 8,
    includeDetails = false,
    outputPath,
    detailPath,
    workbenchDir,
    checkpointDir,
    runId,
    resumeCheckpoint,
    mergeLibrary,
    onProgress,
    signal,
  } = options
  if (!Array.isArray(archivePaths) || archivePaths.length === 0) fail('没有可处理的压缩包')
  const notify = (state) => {
    try { onProgress?.(state) } catch {
      // Progress reporting is best-effort and must never fail a batch.
    }
  }
  notify({ phase: 'scan', processed: 0, total: 0, current: null })

  const warnings = []
  const archiveHashes = new Map()
  let tasks = []
  let library = null
  let skippedExisting = 0
  const archiveSummaries = []
  const displayNames = archiveDisplayNames(archivePaths)
  const availableBoxes = []
  let target
    for (let index = 0; index < archivePaths.length; index++) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
      const archivePath = archivePaths[index]
      const archiveName = displayNames.get(archivePath) ?? path.basename(archivePath)
      const summary = {
        archive: archiveName,
        path: archivePath,
        images: 0,
        rows: 0,
        recognized: 0,
        needsReview: 0,
        unrecognized: 0,
        availableBoxes: [],
      }
      archiveSummaries.push(summary)
      try {
        const buffer = await fsp.readFile(archivePath)
        archiveHashes.set(archiveName, createHash('sha256').update(buffer).digest('hex'))
        const entries = readZip(buffer)
        const metadata = readCategorizerMetadata(buffer, entries)
        if (!metadata.manifest && !metadata.records && !metadata.samplesCsv) {
          warnings.push(`${archiveName} 不是 Categorizer 导出（缺少 manifest/records/samples.csv），已跳过`)
          archiveSummaries.pop()
          continue
        }
        const catalog = buildImageCatalog({
          buffer,
          entries,
          manifest: metadata.manifest,
          records: metadata.records,
          samplesCsv: metadata.samplesCsv,
          boxesFilter,
          includeHistory,
        })
        summary.availableBoxes = catalog.boxNames
        availableBoxes.push(...catalog.boxNames)
        const unsupported = new Set()
        for (const raw of metadata.manifest?.images ?? []) {
          if (typeof raw.path === 'string' && isUnsupportedImagePath(raw.path)) unsupported.add(raw.path)
        }
        for (const entry of entries) {
          if (!entry.isDirectory && isUnsupportedImagePath(entry.name)) unsupported.add(entry.name)
        }
        if (unsupported.size > 0) {
          warnings.push(`${archiveName} 跳过 ${unsupported.size} 张 HEIC/TIFF/BMP 图片（当前不支持）：${[...unsupported].slice(0, 3).join('、')}`)
        }
        if (catalog.images.length === 0) {
          warnings.push(boxesFilter?.length
            ? `${archiveName} 没有匹配盒子 ${boxesFilter.join('、')}；包内盒子：${catalog.boxNames.join('、') || '无可识别盒子'}`
            : `${archiveName} 中没有找到可处理的图片`)
          continue
        }
        const byName = imageEntryMap(entries)
        for (const image of catalog.images) {
          const bytes = extractImageBytes(buffer, byName, image, warnings)
          if (!bytes) continue
          tasks.push({
            ctx,
            image,
            bytes,
            archiveName,
            knownCodes: catalog.boxKnownCodes[image.boxName] ?? [],
            signal,
          })
        }
        summary.images = tasks.filter(task => task.archiveName === archiveName).length
        if (summary.images === 0) warnings.push(`${archiveName} 的图片均未能读取`)
      } catch (error) {
        warnings.push(`${archiveName} 处理失败：${error.message}`)
      }
    }

    if (mergeLibrary) {
      library = await readLibraryState({ workbenchDir, outputPath, detailPath })
      if (!library) {
        library = await seedLibraryFromRuns({ workbenchDir, outputPath, detailPath, includeDetails })
      }
      if (library) {
        const known = new Set(library.rows.map(libraryKeyFromRow))
        const before = tasks.length
        tasks = tasks.filter(task => !known.has(libraryKeyFromTask(task)))
        skippedExisting = before - tasks.length
        for (const summary of archiveSummaries) {
          summary.images = tasks.filter(task => task.archiveName === summary.archive).length
        }
        if (skippedExisting > 0) warnings.push(`样本库已有 ${skippedExisting} 张图片，本次跳过`)
      }
    }
    if (tasks.length === 0) {
      if (mergeLibrary && library) {
        return {
          rows: library.rows,
          details: library.details,
          archiveSummaries,
          warnings: [...new Set(warnings)],
          outputPath,
          detailPath: includeDetails ? detailPath : '',
          availableBoxes: [...new Set(library.rows.map(row => row['盒名称']).filter(Boolean))]
            .sort((left, right) => left.localeCompare(right, 'zh-Hans-CN')),
          model: '',
          usage: emptyUsage(),
          workbenchDir: workbenchDir ?? '',
          library: true,
          newRows: 0,
          skippedRows: skippedExisting,
          totalRows: library.rows.length,
        }
      }
      throw new Error(`没有可处理的图片。${warnings.length > 0 ? warnings.join('；') : '请确认 ZIP 内包含图片且盒子筛选正确。'}`)
    }
    if (workbenchDir) {
      await fsp.mkdir(workbenchDir, { recursive: true })
      const imageBase = mergeLibrary && library ? library.rows.length : 0
      tasks.forEach((task, index) => {
        task.workbench = {
          dir: workbenchDir,
          index: imageBase + index,
          ...(mergeLibrary
            ? { prefix: `${String(runId ?? 'run').replace(/[^A-Za-z0-9._-]/g, '-')}-${index}` }
            : {}),
        }
      })
    }
    const taskKeys = tasks.map(checkpointTaskKey)
    const contributingArchives = [...new Set(tasks.map(task => task.archiveName))]
    const signature = checkpointSignature({
      runId,
      archivePaths,
      archiveFingerprint: contributingArchives.map(name => ({ name, sha256: archiveHashes.get(name) ?? '' })),
      boxesFilter,
      includeHistory,
      includeUnrecognized,
      maxCandidates,
      includeDetails,
      outputPath,
      detailPath,
      taskKeys,
    })
    const checkpointFile = runId ? path.join(checkpointDir || workbenchDir, 'checkpoint.json') : ''
    if (checkpointFile) await fsp.mkdir(path.dirname(checkpointFile), { recursive: true })
    let checkpointQueue = Promise.resolve()
    let checkpointDirty = false
    let checkpointState = null

    function persistCheckpoint() {
      if (!checkpointFile || !checkpointState) return Promise.resolve()
      checkpointDirty = true
      checkpointQueue = checkpointQueue.then(async () => {
        if (!checkpointDirty) return
        checkpointDirty = false
        checkpointState.updatedAt = new Date().toISOString()
        const temp = `${checkpointFile}.${process.pid}.${Date.now()}.tmp`
        await fsp.writeFile(temp, JSON.stringify(checkpointState, null, 2), 'utf8')
        await fsp.rename(temp, checkpointFile)
      }).catch(error => {
        warnings.push(`保存续接进度失败：${error.message}`)
      })
      return checkpointQueue
    }

    const outcomes = new Array(tasks.length)
    let resumedCount = 0
    if (checkpointFile) {
      if (resumeCheckpoint) {
        if (!checkpointMatches(resumeCheckpoint, signature)) {
          fail('无法续接上次识别：输入文件或识别选项已经变化，请重新开始一次识别。')
        }
        checkpointState = {
          version: CHECKPOINT_VERSION,
          runId,
          createdAt: resumeCheckpoint.createdAt ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          outputPath: outputPath ?? '',
          detailPath: includeDetails ? (detailPath ?? '') : '',
          signature,
          completed: resumeCheckpoint.completed ?? {},
          complete: false,
        }
      } else {
        checkpointState = {
          version: CHECKPOINT_VERSION,
          runId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          outputPath: outputPath ?? '',
          detailPath: includeDetails ? (detailPath ?? '') : '',
          signature,
          completed: {},
          complete: false,
        }
      }
      const validCompleted = {}
      for (const [indexText, entry] of Object.entries(checkpointState.completed)) {
        const index = Number(indexText)
        if (!Number.isInteger(index) || index < 0 || index >= tasks.length) continue
        if (entry?.key !== taskKeys[index] || !entry?.outcome) continue
        outcomes[index] = entry.outcome
        validCompleted[index] = entry
        resumedCount += 1
      }
      checkpointState.completed = validCompleted
      await persistCheckpoint()
    } else if (resumeCheckpoint) {
      fail('续接任务缺少工作台任务 ID。')
    }
    const pending = []
    for (let index = 0; index < tasks.length; index++) {
      if (!outcomes[index]) pending.push(index)
    }
    target = await resolveVisionTarget(ctx, agent, signal)
    signal?.throwIfAborted?.()
    notify({ phase: 'recognizing', processed: resumedCount, total: tasks.length, current: null })
    let processed = resumedCount
    await mapLimit(pending, MODEL_CONCURRENCY, async (taskIndex) => {
      const task = tasks[taskIndex]
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError')
      notify({
        phase: 'recognizing',
        processed,
        total: tasks.length,
        current: {
          index: task.workbench?.index,
          coordinate: task.image.boxCoordinate,
          archive: task.archiveName,
          imagePath: task.image.path,
        },
      })
      const outcome = await processTask(task, target, maxCandidates)
      outcomes[taskIndex] = outcome
      if (checkpointState) {
        checkpointState.completed[taskIndex] = { key: taskKeys[taskIndex], outcome }
        await persistCheckpoint()
      }
      processed += 1
      notify({ phase: 'recognizing', processed, total: tasks.length, current: null })
    })
    notify({ phase: 'done', processed: tasks.length, total: tasks.length, current: null })
    signal?.throwIfAborted?.()
    const failures = outcomes.filter(outcome => outcome.error)
    if (failures.length === outcomes.length) {
      throw new Error(`所有图片识别失败：${failures[0]?.error ?? '未知错误'}`)
    }
    if (failures.length > 0) {
      warnings.push(`${failures.length} 张图片识别失败，已按未识别写入 CSV：${failures.slice(0, 3).map(item => item.error).join('；')}`)
    }

    const usage = emptyUsage()
    for (const outcome of outcomes) addUsage(usage, outcome.usage)
    const newRows = []
    const newDetails = []
    for (const outcome of outcomes) {
      const archiveName = outcome.row['压缩包']
      const summary = archiveSummaries.find(item => item.archive === archiveName)
      if (summary) {
        if (outcome.row['识别状态'] === '未识别') summary.unrecognized++
        else if (outcome.row['识别状态'] === '需复核') summary.needsReview++
        else summary.recognized++
      }
      if (outcome.row['识别状态'] === '未识别' && !includeUnrecognized) continue
      newRows.push(outcome.row)
      if (includeDetails) newDetails.push(outcome.detail)
    }
    const toSidecar = (row, index) => ({
      index,
      archive: row['压缩包'],
      coordinate: row['盒子坐标'],
      imagePath: row['图片路径'],
      boxName: row['盒名称'],
      slot: row['格位'],
      sampleId: row['样本ID'],
      original: row.__workbench?.original ?? '',
      crops: row.__workbench?.crops ?? [],
      primaryRotation: row.__workbench?.primaryRotation ?? (Number(row['识别旋转角度(顺时针)']) || 0),
    })

    let rows = newRows
    let details = newDetails
    let sidecarRows = newRows.map(toSidecar)
    let jobId = runId ?? ''
    let jobCreatedAt = checkpointState?.createdAt ?? new Date().toISOString()
    let jobWarnings = []
    if (mergeLibrary && library) {
      const latest = await readLibraryState({ workbenchDir, outputPath, detailPath }) ?? library
      const latestKeys = new Set(latest.rows.map(libraryKeyFromRow))
      const rowsToAdd = newRows.filter(row => !latestKeys.has(libraryKeyFromRow(row)))
      const offset = latest.rows.length
      rows = [...latest.rows, ...rowsToAdd]
      details = [...(latest.details ?? []), ...newDetails]
      sidecarRows = [
        ...(latest.sidecarRows ?? []),
        ...rowsToAdd.map((row, index) => toSidecar(row, offset + index)),
      ]
      jobId = 'library'
      jobCreatedAt = latest.createdAt || checkpointState?.createdAt || jobCreatedAt
      jobWarnings = latest.warnings ?? []
      skippedExisting += newRows.length - rowsToAdd.length
    }

    if (outputPath) {
      await fsp.mkdir(path.dirname(outputPath), { recursive: true })
      const csv = stringifyCsv([MAIN_HEADERS, ...rows.map(row => MAIN_HEADERS.map(header => row[header] ?? ''))])
      await fsp.writeFile(outputPath, csv, 'utf8')
    }
    if (includeDetails && detailPath) {
      await fsp.mkdir(path.dirname(detailPath), { recursive: true })
      const csv = stringifyCsv([DETAIL_HEADERS, ...details.map(row => DETAIL_HEADERS.map(header => row[header] ?? ''))])
      await fsp.writeFile(detailPath, csv, 'utf8')
    }
    if (workbenchDir) {
      await fsp.mkdir(workbenchDir, { recursive: true })
      const job = {
        version: 1,
        id: jobId,
        createdAt: jobCreatedAt,
        mainCsv: outputPath ?? '',
        detailCsv: includeDetails ? (detailPath ?? '') : '',
        warnings: [...new Set([...jobWarnings, ...warnings])],
        rows: sidecarRows,
      }
      await fsp.writeFile(path.join(workbenchDir, 'job.json'), JSON.stringify(job, null, 2), 'utf8')
    }
    if (checkpointState) {
      checkpointState.complete = true
      await persistCheckpoint()
    }

    return {
      rows,
      details,
      archiveSummaries,
      warnings: [...new Set(warnings)],
      outputPath,
      detailPath: includeDetails ? detailPath : '',
      availableBoxes: [...new Set(availableBoxes.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
      model: target ? `${target.provider}/${target.model}` : '',
      usage,
      workbenchDir: workbenchDir ?? '',
      library: Boolean(mergeLibrary && library),
      newRows: newRows.length,
      skippedRows: skippedExisting,
      totalRows: rows.length,
    }
}
