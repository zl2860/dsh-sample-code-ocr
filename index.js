import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import z from '@deepseek-ai/schemastery'

import { configureRecognitionProvider, resolveRecognitionProvider } from './lib/provider.mjs'
import { configureQwenOcr, resolveQwenOcrConfig, validateQwenOcrKey } from './lib/qwen-ocr.mjs'
import { processArchives } from './lib/pipeline.mjs'
import { parseCsvObjects } from './lib/csv.mjs'
import { readZip } from './lib/zip.mjs'
import { buildImageCatalog, readCategorizerMetadata } from './lib/categorizer.mjs'
import { startWorkbenchServer } from './lib/workbench-server.mjs'

export const name = 'sample-code-ocr'
export const inject = ['tools', 'commands', 'workingDirectory']

const TOOL_NAME = 'sample_code_ocr'
const ALLOWED_ARGS = new Set([
  'archives', 'boxes', 'candidates', 'includeUnrecognized', 'includeHistory', 'details', 'output', 'runId', 'resume', 'library',
])

/** Active UI command runs keyed by the client-generated run id. */
const activeRuns = new Map()

let workbenchServerPromise

function getWorkbenchServer() {
  if (!workbenchServerPromise) {
    workbenchServerPromise = startWorkbenchServer({
      htmlPath: fileURLToPath(new URL('./lib/workbench-page.html', import.meta.url)),
    })
  }
  return workbenchServerPromise
}

function fail(message) {
  throw new Error(message)
}

function parseArgs(args) {
  if (args === null || args === undefined) args = {}
  if (typeof args !== 'object' || Array.isArray(args)) fail('参数必须是一个对象')
  for (const key of Object.keys(args)) {
    if (!ALLOWED_ARGS.has(key)) fail(`不支持的参数：${key}`)
  }
  const stringArray = (name) => {
    const value = args[name]
    if (value === undefined) return []
    if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || item.trim() === '')) {
      fail(`${name} 必须是非空字符串数组`)
    }
    return value
  }
  const boolean = (name, fallback) => {
    if (args[name] === undefined) return fallback
    if (typeof args[name] !== 'boolean') fail(`${name} 必须是布尔值`)
    return args[name]
  }
  let candidates = args.candidates === undefined ? 8 : args.candidates
  if (!Number.isInteger(candidates) || candidates < 1 || candidates > 10) fail('candidates 必须是 1 到 10 的整数')
  const output = args.output
  if (output !== undefined && (typeof output !== 'string' || output.trim() === '')) fail('output 必须是非空字符串')
  const runId = args.runId
  if (runId !== undefined && (typeof runId !== 'string' || runId.trim() === '')) fail('runId 必须是非空字符串')
  return {
    archives: stringArray('archives'),
    boxes: stringArray('boxes'),
    candidates,
    includeUnrecognized: boolean('includeUnrecognized', true),
    includeHistory: boolean('includeHistory', false),
    details: boolean('details', false),
    output: output?.trim(),
    runId: runId?.trim(),
    resume: boolean('resume', false),
    library: boolean('library', false),
  }
}

function parseCommandArgs(rawInput) {
  const trimmed = String(rawInput ?? '').trim()
  if (trimmed === '') return {}
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed
    try {
      parsed = JSON.parse(trimmed)
    } catch (error) {
      fail(`命令参数不是有效 JSON：${error.message}`)
    }
    return Array.isArray(parsed) ? { boxes: parsed } : parsed
  }
  return { boxes: trimmed.split(/[;；]/).map(item => item.trim()).filter(Boolean) }
}

async function pathType(target) {
  try {
    return (await fsp.stat(target)).isDirectory() ? 'dir' : 'file'
  } catch {
    return 'missing'
  }
}

async function collectZips(directory, depth, out, warnings) {
  if (depth > 6) {
    warnings.push(`目录层级过深，已停止扫描：${directory}`)
    return
  }
  let entries
  try {
    entries = await fsp.readdir(directory, { withFileTypes: true })
  } catch (error) {
    warnings.push(`无法读取目录 ${directory}：${error.message}`)
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) await collectZips(target, depth + 1, out, warnings)
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) out.push(target)
  }
}

async function resolveArchiveList(archiveArgs, cwd, warnings) {
  const found = []
  if (archiveArgs.length === 0) {
    const entries = await fsp.readdir(cwd, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) found.push(path.join(cwd, entry.name))
    }
    if (found.length === 0) fail(`当前工作目录没有找到 ZIP：${cwd}。请把压缩包放到这里，或在工具参数里传 archives。`)
  } else {
    for (const raw of archiveArgs) {
      const resolved = path.resolve(cwd, raw)
      const type = await pathType(resolved)
      if (type === 'dir') await collectZips(resolved, 0, found, warnings)
      else if (type === 'file') {
        if (!resolved.toLowerCase().endsWith('.zip')) warnings.push(`已跳过非 ZIP 文件：${raw}`)
        else found.push(resolved)
      } else warnings.push(`找不到压缩包：${raw}`)
    }
    if (found.length === 0) fail('没有找到可处理的 ZIP 压缩包。')
  }
  const unique = [...new Set(found.map(item => path.resolve(item)))]
  unique.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true }))
  return unique
}

function localTimestamp(date = new Date()) {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function resolveOutputPaths(outputArg, cwd, includeDetails) {
  const stamp = localTimestamp()
  let outputPath
  let outputDirectory
  if (outputArg) {
    const target = path.resolve(cwd, outputArg)
    const type = await pathType(target)
    const extension = path.extname(target).toLowerCase()
    if (type === 'dir' || (type === 'missing' && extension !== '.csv')) {
      outputDirectory = target
      outputPath = path.join(outputDirectory, `样本编码识别-${stamp}.csv`)
    } else {
      if (extension !== '.csv') fail('output 必须是一个目录，或一个以 .csv 结尾的文件')
      outputDirectory = path.dirname(target)
      outputPath = target
    }
  } else {
    outputDirectory = path.join(cwd, '样本编码识别结果')
    outputPath = path.join(outputDirectory, `样本编码识别-${stamp}.csv`)
  }
  const parsedOutput = path.parse(outputPath)
  const basename = path.join(parsedOutput.dir, parsedOutput.name)
  return {
    outputPath,
    detailPath: includeDetails ? `${basename}-明细.csv` : '',
    outputDirectory,
  }
}

async function resumeRoot(outputArg, cwd) {
  if (!outputArg) return path.join(cwd, '样本编码识别结果')
  const target = path.resolve(cwd, outputArg)
  const type = await pathType(target)
  const extension = path.extname(target).toLowerCase()
  if (type === 'dir' || (type === 'missing' && extension !== '.csv')) return target
  return path.dirname(target)
}

async function loadResumeCheckpoint(args, cwd) {
  if (!args.runId) fail('续接需要 runId')
  const root = await resumeRoot(args.output, cwd)
  const workbenchDir = path.join(root, '工作台', args.runId)
  let checkpoint
  try {
    checkpoint = JSON.parse(await fsp.readFile(path.join(workbenchDir, 'checkpoint.json'), 'utf8'))
  } catch {
    fail('没有找到可继续的识别进度；请开始一次新的识别。')
  }
  return { checkpoint, workbenchDir }
}

function recordChecks(rows) {
  const checks = { consistent: 0, inconsistent: 0, empty: 0, unrecognized: 0 }
  for (const row of rows) {
    if (row['记录核对'] === '一致') checks.consistent++
    else if (row['记录核对'] === '不一致') checks.inconsistent++
    else if (row['记录核对'] === '原记录为空') checks.empty++
    else if (row['记录核对'] === '未识别') checks.unrecognized++
  }
  return checks
}

function totals(result) {
  const images = result.archiveSummaries.reduce((sum, item) => sum + item.images, 0)
  const recognized = result.archiveSummaries.reduce((sum, item) => sum + item.recognized, 0)
  const needsReview = result.archiveSummaries.reduce((sum, item) => sum + item.needsReview, 0)
  const unrecognized = result.archiveSummaries.reduce((sum, item) => sum + item.unrecognized, 0)
  return { images, recognized, needsReview, unrecognized }
}

function rowStatusCounts(rows) {
  const counts = { total: rows.length, recognized: 0, needsReview: 0, unrecognized: 0, confirmed: 0, modified: 0, pending: 0 }
  for (const row of rows) {
    if (row['识别状态'] === '已识别') counts.recognized++
    else if (row['识别状态'] === '需复核') counts.needsReview++
    else if (row['识别状态'] === '未识别') counts.unrecognized++
    if (row['人工处理'] === '已确认') counts.confirmed++
    if (row['修改过'] === '是' || row['人工处理'] === '已修改') counts.modified++
    if (!row['人工处理']) counts.pending++
  }
  return counts
}

function usageText(usage) {
  const input = usage?.inputTokens ?? 0
  const output = usage?.outputTokens ?? 0
  return `输入 ${input} / 输出 ${output} tokens`
}

function commandText(result, paths) {
  const counts = totals(result)
  const lines = [
    result.library ? '样本库更新完成' : '样本编码识别完成',
    `压缩包 ${result.archiveSummaries.length} 个，图片 ${counts.images} 张；已识别 ${counts.recognized}，需复核 ${counts.needsReview}，未识别 ${counts.unrecognized}。`,
    `CSV：${paths.outputPath}`,
    ...(result.detailPath ? [`明细：${result.detailPath}`] : []),
    ...(result.model ? [`模型：${result.model}`] : []),
    ...(result.usage ? [`Token：${usageText(result.usage)}`] : []),
  ]
  if (result.library) {
    lines.push(`样本库：本次新增 ${result.newRows ?? 0}，跳过已识别 ${result.skippedRows ?? 0}，合计 ${result.totalRows ?? result.rows.length} 条。`)
  }
  if (Array.isArray(result.rows) && result.rows.length > 0) {
    lines.push('预览：')
    for (const row of result.rows.slice(0, 6)) {
      const candidates = row['候选值'] ? ` 〔候选：${row['候选值']}〕` : ''
      lines.push(`- ${row['盒子坐标'] || row['图片路径'] || '未命名'}：${row['识别编号'] || '（未识别）'}${candidates} [${row['识别状态']}]`)
    }
    if (result.rows.length > 6) lines.push(`…共 ${result.rows.length} 行，详见 CSV。`)
  }
  if (result.warnings.length > 0) {
    lines.push(`提示：${result.warnings.slice(0, 4).join('；')}`)
  }
  return lines.join('\n')
}

async function runBatch(ctx, agent, args, signal, hooks = {}) {
  const cwd = agent ? await ctx.workingDirectory.ensure(agent, signal) : process.cwd()
  const warnings = []
  const archivePaths = await resolveArchiveList(args.archives, cwd, warnings)
  const resume = args.resume ? await loadResumeCheckpoint(args, cwd) : undefined
  const resumeOutputPath = resume
    ? (resume.checkpoint.outputPath || resume.checkpoint.signature?.outputPath)
    : ''
  const libraryRoot = args.library ? await resumeRoot(args.output, cwd) : ''
  const libraryDir = libraryRoot ? path.join(libraryRoot, '工作台', 'library') : ''
  const paths = resume
    ? {
      outputPath: resumeOutputPath,
      detailPath: resume.checkpoint.detailPath || resume.checkpoint.signature?.detailPath || '',
      outputDirectory: path.dirname(resumeOutputPath),
    }
    : args.library
      ? {
        outputPath: path.join(libraryDir, '样本库.csv'),
        detailPath: args.details ? path.join(libraryDir, '样本库-明细.csv') : '',
        outputDirectory: libraryDir,
      }
      : await resolveOutputPaths(args.output, cwd, args.details)
  const workbenchDir = args.library
    ? (resume ? path.dirname(resumeOutputPath) : libraryDir)
    : resume?.workbenchDir
      ?? (args.runId ? path.join(path.dirname(paths.outputPath), '工作台', args.runId) : '')
  const checkpointDir = args.library
    ? (resume?.workbenchDir ?? (args.runId ? path.join(libraryRoot, '工作台', args.runId) : ''))
    : workbenchDir
  signal?.throwIfAborted?.()
  hooks.onStart?.({ cwd, paths, workbenchDir })
  const result = await processArchives({
    ctx,
    agent,
    archivePaths,
    boxesFilter: args.boxes,
    includeHistory: args.includeHistory,
    includeUnrecognized: args.includeUnrecognized,
    maxCandidates: args.candidates,
    includeDetails: args.details,
    outputPath: paths.outputPath,
    detailPath: paths.detailPath,
    workbenchDir,
    checkpointDir,
    runId: args.runId,
    resumeCheckpoint: resume?.checkpoint,
    mergeLibrary: args.library,
    onProgress: hooks.onProgress,
    signal,
  })
  return {
    paths,
    result,
    warnings: [...new Set([...warnings, ...result.warnings])],
    workbenchDir,
  }
}

export const Config = z.object({
  provider: z.string().description('识别引擎：dsh（默认，DSH 当前 DeepSeek 多模态模型）或 qwen（阿里云百炼 Qwen OCR）').default('dsh'),
  qwenApiKey: z.string().description('阿里云百炼 API Key，仅 qwen 模式需要').default(''),
  qwenModel: z.string().description('Qwen OCR 模型：默认 qwen3.5-ocr，也可用 qwen-vl-ocr').default('qwen3.5-ocr'),
  qwenBaseUrl: z.string().description('Qwen OCR API 地址，默认 https://dashscope.aliyuncs.com/compatible-mode/v1').default('https://dashscope.aliyuncs.com/compatible-mode/v1'),
})

/**
 * Older versions stored a third-party provider's fields in this plugin's row.
 * That engine is no longer supported, so remove those fields through DSH's
 * config editor. The editor restarts the plugin; the next apply sees a clean
 * configuration.
 */
function cleanupLegacyProviderFields(ctx) {
  const legacyFields = ['apiKey', 'model', 'baseUrl']
  const entry = ctx.fiber.entry
  const editor = ctx.get('configEditor')
  if (entry === undefined || editor === undefined || typeof editor.configuration !== 'function') return
  let configuration
  try {
    configuration = editor.configuration()
  } catch {
    return
  }
  const row = Array.isArray(configuration) ? configuration.find(item => item?.entry === entry) : undefined
  const raw = { ...(row?.inherited ?? {}), ...(row?.override ?? {}) }
  const hasLegacy = legacyFields.some(field => Object.prototype.hasOwnProperty.call(raw, field))
  if (!hasLegacy && ['dsh', 'qwen'].includes(raw.provider)) return
  void editor.edit(entry, current => {
    const next = { ...current }
    for (const field of legacyFields) delete next[field]
    if (!['dsh', 'qwen'].includes(next.provider)) next.provider = 'dsh'
    return next
  }).catch(error => console.warn('[sample-code-ocr] legacy provider cleanup failed:', error?.message ?? error))
}

export function apply(ctx, config) {
  configureRecognitionProvider(config)
  configureQwenOcr(config)
  cleanupLegacyProviderFields(ctx)
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: true }, ctx.fiber))
  })
  const workbenchReady = getWorkbenchServer()
  workbenchReady.catch(error => console.warn('[sample-code-ocr] workbench server unavailable:', error?.message ?? error))
  ctx.effect(() => () => {
    void workbenchReady.then(server => server.close()).catch(() => {})
  }, 'sample-code-ocr: close workbench server')
  ctx.tools.register({
    name: TOOL_NAME,
    description: '识别 Categorizer 导出的照片 ZIP 中的样本管标签编码，并按盒子坐标整理成 CSV。'
      + '默认使用 DSH 当前选择的多模态 DeepSeek 模型识别；如果当前模型不支持图片，会在开始前报错。也可以在插件配置里把 provider 改成 qwen，使用阿里云百炼 Qwen OCR。'
      + '自动裁切标签并尝试 0/90/180/270 度旋转，保留模型给出的多个候选值；数字、LQ 等字母开头均可。'
      + '默认处理当前工作目录下所有 ZIP；可用 boxes 限定盒子（例如 ["测试 1223"]）。'
      + '输出包含盒子坐标、识别编号、候选值、识别状态、原记录核对、识别方向和模型信息。'
      + '传 library:true 时并入持久样本库，只识别样本库中没有的新图片。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        archives: { type: 'array', items: { type: 'string' }, description: '一个或多个 ZIP 路径或目录；目录会递归查找 ZIP。省略时处理当前工作目录下的所有 ZIP。' },
        boxes: { type: 'array', items: { type: 'string' }, description: '只处理指定盒子名称，例如 ["测试 1223"]；省略时处理包内所有盒子。' },
        candidates: { type: 'integer', description: '每个标签最多保留多少个候选值，默认 8，范围 1-10。' },
        includeUnrecognized: { type: 'boolean', description: '是否把未识别出编码的图片也写入 CSV，默认 true。' },
        includeHistory: { type: 'boolean', description: '是否处理 manifest 中 current=false 或 _history 的图片，默认 false。' },
        details: { type: 'boolean', description: '是否额外写出一份模型原始回答明细 CSV，默认 false。' },
        output: { type: 'string', description: '输出 CSV 文件或输出目录；相对路径基于当前工作目录。省略时写到“样本编码识别结果/”下。' },
        library: { type: 'boolean', description: '是否把结果并入持久样本库（工作台 library），只识别样本库中没有的新图片；默认 false。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['output', 'details', 'rows', 'images', 'recognized', 'needsReview', 'unrecognized', 'archives', 'availableBoxes', 'warnings', 'preview', 'recordChecks', 'model', 'usage', 'library', 'newRows', 'skippedRows', 'totalRows'],
        properties: {
          output: { type: 'string' },
          details: { type: 'string' },
          rows: { type: 'integer' },
          images: { type: 'integer' },
          recognized: { type: 'integer' },
          needsReview: { type: 'integer' },
          unrecognized: { type: 'integer' },
          archives: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['archive', 'images', 'rows', 'recognized', 'needsReview', 'unrecognized'],
              properties: {
                archive: { type: 'string' },
                images: { type: 'integer' },
                rows: { type: 'integer' },
                recognized: { type: 'integer' },
                needsReview: { type: 'integer' },
                unrecognized: { type: 'integer' },
              },
            },
          },
          availableBoxes: { type: 'array', items: { type: 'string' } },
          warnings: { type: 'array', items: { type: 'string' } },
          preview: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['coordinate', 'image', 'code', 'candidates', 'status', 'confidence'],
              properties: {
                coordinate: { type: 'string' },
                image: { type: 'string' },
                code: { type: 'string' },
                candidates: { type: 'string' },
                status: { type: 'string' },
                confidence: { type: 'string' },
              },
            },
          },
          recordChecks: {
            type: 'object',
            additionalProperties: false,
            required: ['consistent', 'inconsistent', 'empty', 'unrecognized'],
            properties: {
              consistent: { type: 'integer' },
              inconsistent: { type: 'integer' },
              empty: { type: 'integer' },
              unrecognized: { type: 'integer' },
            },
          },
          model: { type: 'string' },
          library: { type: 'boolean' },
          newRows: { type: 'integer' },
          skippedRows: { type: 'integer' },
          totalRows: { type: 'integer' },
          usage: {
            type: 'object',
            additionalProperties: false,
            required: ['inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'],
            properties: {
              inputTokens: { type: 'integer' },
              outputTokens: { type: 'integer' },
              totalTokens: { type: 'integer' },
              cacheReadTokens: { type: 'integer' },
              cacheWriteTokens: { type: 'integer' },
              reasoningTokens: { type: 'integer' },
            },
          },
        },
      },
      render(_args, value) {
        const counts = `${value.archives.length} 个压缩包 / ${value.images} 张图片：已识别 ${value.recognized}，需复核 ${value.needsReview}，未识别 ${value.unrecognized}`
        const lines = [
          `已写入 CSV：${value.output}`,
          value.details ? `模型明细：${value.details}` : '',
          counts,
        ].filter(Boolean)
        if (value.archives.length > 0) {
          const shownArchives = value.archives.slice(0, 5)
          lines.push(`压缩包：${shownArchives.map(item => `${item.archive}（${item.images} 张图，${item.rows} 行）`).join('；')}${value.archives.length > shownArchives.length ? `；…另 ${value.archives.length - shownArchives.length} 个` : ''}`)
        }
        lines.push(`记录核对：一致 ${value.recordChecks.consistent}，不一致 ${value.recordChecks.inconsistent}，原记录为空 ${value.recordChecks.empty}，未识别 ${value.recordChecks.unrecognized}`)
        if (value.model) lines.push(`识别模型：${value.model}`)
        if (value.usage) lines.push(`模型用量：${usageText(value.usage)}`)
        lines.push('识别编号与候选值由当前识别引擎给出；请重点复核“需复核”行。')
        if (value.availableBoxes.length > 0) lines.push(`包内盒子：${value.availableBoxes.join('、')}`)
        if (value.preview.length > 0) {
          const previewRows = value.preview.slice(0, 8)
          lines.push(`预览（显示 ${previewRows.length} / 共 ${value.rows} 行）：`)
          for (const row of previewRows) {
            lines.push(`- ${row.coordinate || row.image}：${row.code || '（未识别）'}${row.candidates ? ` 〔候选：${row.candidates}〕` : ''} [${row.status}${row.confidence ? ` / ${row.confidence}` : ''}]`)
          }
        }
        if (value.warnings.length > 0) {
          const shownWarnings = value.warnings.slice(0, 8)
          lines.push(`提示（显示 ${shownWarnings.length} / 共 ${value.warnings.length} 条）：`)
          for (const warning of shownWarnings) lines.push(`- ${warning}`)
        }
        if (value.library) lines.push(`样本库：新增 ${value.newRows}，跳过已识别 ${value.skippedRows}，合计 ${value.totalRows} 条。`)
        lines.push('Excel 导入时请把编码列设为文本，以保留前导 0。')
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(rawArgs, exec) {
      const args = parseArgs(rawArgs)
      const { paths, result, warnings } = await runBatch(ctx, exec.agent, args, exec.signal)
      const checks = recordChecks(result.rows)
      const counts = totals(result)
      return {
        output: paths.outputPath,
        details: args.details ? paths.detailPath : '',
        rows: result.rows.length,
        images: counts.images,
        recognized: counts.recognized,
        needsReview: counts.needsReview,
        unrecognized: counts.unrecognized,
        archives: result.archiveSummaries.map(item => ({
          archive: item.archive,
          images: item.images,
          rows: result.rows.filter(row => row['压缩包'] === item.archive).length,
          recognized: item.recognized,
          needsReview: item.needsReview,
          unrecognized: item.unrecognized,
        })),
        availableBoxes: result.availableBoxes,
        warnings,
        recordChecks: checks,
        preview: result.rows.slice(0, 12).map(row => ({
          coordinate: row['盒子坐标'],
          image: row['图片路径'],
          code: row['识别编号'],
          candidates: row['候选值'],
          status: row['识别状态'],
          confidence: row['识别可信度'],
        })),
        model: result.model,
        library: Boolean(result.library),
        newRows: result.newRows ?? result.rows.length,
        skippedRows: result.skippedRows ?? 0,
        totalRows: result.totalRows ?? result.rows.length,
        usage: result.usage,
      }
    },
  })



  ctx.tools.register({
    name: 'sample_code_ocr_cleanup_config',
    description: '一次性的配置清理工具：删除本插件历史版本留下的旧引擎字段，只保留当前引擎设置。',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'removed'],
        properties: {
          ok: { type: 'boolean' },
          removed: { type: 'boolean' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: value?.ok ? '旧配置字段已清理。' : `配置清理失败：${value?.error || '未知错误'}` }]
      },
    },
    async execute() {
      const entry = ctx.fiber.entry
      const editor = ctx.get('configEditor')
      if (entry === undefined || editor === undefined) {
        return { ok: false, removed: false, error: '当前 profile 不支持插件配置编辑' }
      }
      try {
        await editor.edit(entry, current => {
          const next = { ...current }
          for (const field of ['apiKey', 'model', 'baseUrl']) delete next[field]
          if (!['dsh', 'qwen'].includes(next.provider)) next.provider = 'dsh'
          return next
        })
        return { ok: true, removed: true }
      } catch (error) {
        return { ok: false, removed: false, error: error.message || '配置清理失败' }
      }
    },
  })

  ctx.effect(() => ctx.commands.register({
    name: 'sample_code_ocr_status',
    description: '检查当前识别引擎状态和 Qwen OCR Key 是否已配置',
    recordInput: false,
    handler() {
      if (resolveRecognitionProvider() === 'dsh') return { kind: 'success', text: 'RECOGNITION=dsh' }
      const qwen = resolveQwenOcrConfig()
      if (!qwen) return { kind: 'success', text: 'RECOGNITION=qwen_missing' }
      const problem = validateQwenOcrKey(qwen.apiKey)
      if (problem) return { kind: 'success', text: `RECOGNITION=qwen_invalid\n${problem}` }
      return { kind: 'success', text: 'RECOGNITION=qwen_ready' }
    },
  }), 'sample-code-ocr: recognition status command')

  ctx.effect(() => ctx.commands.register({
    name: 'sample_code_ocr_qwen_set',
    description: '保存 Qwen OCR API Key 到 DSH 插件配置',
    recordInput: false,
    async handler(invocation) {
      const apiKey = invocation.rawInput.trim()
      if (apiKey === '') return { kind: 'error', text: '缺少 Qwen OCR API Key' }
      const keyProblem = validateQwenOcrKey(apiKey)
      if (keyProblem) return { kind: 'error', text: keyProblem }
      const entry = ctx.fiber.entry
      const editor = ctx.get('configEditor')
      if (!entry || !editor) return { kind: 'error', text: '当前 DSH profile 不支持保存插件配置' }
      try {
        await editor.edit(entry, current => ({ ...current, qwenApiKey: apiKey }))
      } catch (error) {
        return { kind: 'error', text: `Qwen OCR API Key 保存失败：${error.message}` }
      }
      return { kind: 'success', text: 'QWEN_OCR=ready' }
    },
  }), 'sample-code-ocr: Qwen OCR key command')

  ctx.effect(() => ctx.commands.register({
    name: 'sample_code_ocr_provider_set',
    description: '切换识别引擎：dsh 或 qwen',
    recordInput: false,
    async handler(invocation) {
      const provider = invocation.rawInput.trim().toLowerCase()
      if (!['dsh', 'qwen'].includes(provider)) {
        return { kind: 'error', text: '识别引擎只能是 dsh 或 qwen' }
      }
      const entry = ctx.fiber.entry
      const editor = ctx.get('configEditor')
      if (!entry || !editor) return { kind: 'error', text: '当前 DSH profile 不支持保存插件配置' }
      try {
        await editor.edit(entry, current => ({ ...current, provider }))
      } catch (error) {
        return { kind: 'error', text: `识别引擎切换失败：${error.message}` }
      }
      return { kind: 'success', text: `PROVIDER=${provider}` }
    },
  }), 'sample-code-ocr: provider command')

  ctx.effect(() => ctx.commands.register({
    name: 'sample_code_ocr_list_archives',
    description: '列出目录中符合复查要求的 Categorizer ZIP，并检测已核查状态',
    recordInput: false,
    async handler(invocation) {
      try {
        const raw = invocation.rawInput.trim()
        let input = raw
        if (raw.startsWith('{')) {
          let parsed
          try {
            parsed = JSON.parse(raw)
          } catch (error) {
            return { kind: 'error', text: `参数不是有效 JSON：${error.message}` }
          }
          input = typeof parsed?.path === 'string' ? parsed.path.trim() : ''
        }
        if (input === '') return { kind: 'error', text: '缺少目录或 ZIP 路径' }
        const cwd = invocation.agent ? await ctx.workingDirectory.ensure(invocation.agent, invocation.signal) : process.cwd()
        const target = path.resolve(cwd, input)
        const type = await pathType(target)
        if (type === 'missing') return { kind: 'error', text: `找不到路径：${input}` }
        if (type === 'file' && !target.toLowerCase().endsWith('.zip')) {
          return { kind: 'error', text: '请输入目录或 ZIP 文件' }
        }
        const workspace = type === 'dir' ? target : path.dirname(target)
        const archivePaths = []
        const warnings = []
        if (type === 'dir') await collectZips(target, 0, archivePaths, warnings)
        else archivePaths.push(target)
        const libraryPath = path.join(workspace, '样本编码识别结果', '工作台', 'library', '样本库.csv')
        let libraryRows = []
        try {
          libraryRows = parseCsvObjects(await fsp.readFile(libraryPath, 'utf8'))
        } catch {
          libraryRows = []
        }
        const reviewedIds = new Set()
        const modifiedIds = new Set()
        for (const row of libraryRows) {
          const id = String(row['样本ID'] ?? '').trim()
          if (id === '') continue
          if (row['人工处理']) reviewedIds.add(id)
          if (row['修改过'] === '是' || row['人工处理'] === '已修改') modifiedIds.add(id)
        }
        const archives = []
        for (const archivePath of archivePaths) {
          try {
            const buffer = await fsp.readFile(archivePath)
            const entries = readZip(buffer)
            const metadata = readCategorizerMetadata(buffer, entries)
            const catalog = buildImageCatalog({
              buffer,
              entries,
              manifest: metadata.manifest,
              records: metadata.records,
              samplesCsv: metadata.samplesCsv,
              boxesFilter: [],
              includeHistory: false,
            })
            if (catalog.images.length === 0) continue
            const sampleIds = [...new Set(catalog.images.map(image => image.sampleId).filter(Boolean))]
            const reviewed = sampleIds.filter(id => reviewedIds.has(id)).length
            const modified = sampleIds.filter(id => modifiedIds.has(id)).length
            const status = reviewed === sampleIds.length && sampleIds.length > 0
              ? 'reviewed'
              : (reviewed > 0 ? 'partial' : 'new')
            archives.push({
              name: path.basename(archivePath),
              path: archivePath,
              images: catalog.images.length,
              boxes: [...new Set(catalog.images.map(image => image.boxName).filter(Boolean))],
              reviewed,
              modified,
              status,
              alreadyReviewed: status === 'reviewed',
            })
          } catch {
            // Non-Categorizer ZIPs and older plugin archives are not eligible.
          }
        }
        archives.sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN', { numeric: true }))
        return {
          kind: 'success',
          text: JSON.stringify({ ok: true, workspace, library: libraryPath, archives, warnings }),
        }
      } catch (error) {
        return { kind: 'error', text: `扫描压缩包失败：${error.message}` }
      }
    },
  }), 'sample-code-ocr: list archives')

  ctx.effect(() => ctx.commands.register({
    name: TOOL_NAME,
    description: '直接在当前会话识别工作目录中的样本编码 ZIP 并输出 CSV（不经过助手）',
    input: { hint: '[盒子名，或 JSON 选项 {"boxes":["测试 1223"],"details":true}]' },
    recordInput: false,
    async handler(invocation) {
      let args
      try {
        args = parseArgs(parseCommandArgs(invocation.rawInput))
      } catch (error) {
        return { kind: 'error', text: `样本编码识别失败：${error.message}` }
      }
      let controller
      const abortOnHostCancel = () => controller?.abort(invocation.signal.reason)
      if (args.runId !== undefined) {
        if (activeRuns.has(args.runId)) return { kind: 'error', text: `已有相同 runId 的识别任务在运行：${args.runId}` }
        controller = new AbortController()
        activeRuns.set(args.runId, controller)
        if (invocation.signal.aborted) controller.abort(invocation.signal.reason)
        else invocation.signal.addEventListener('abort', abortOnHostCancel, { once: true })
      }
      const runSignal = controller?.signal ?? invocation.signal
      let server
      try {
        const hooks = {}
        if (args.runId !== undefined) {
          server = await workbenchReady
          hooks.onStart = ({ cwd, paths, workbenchDir }) => {
            server.registerJob({
              id: args.runId,
              dir: cwd,
              workbenchDir,
              mainCsv: paths.outputPath,
              detailCsv: args.details ? paths.detailPath : '',
            })
          }
          hooks.onProgress = (progress) => {
            server.updateJob(args.runId, { progress, status: 'running' })
          }
        }
        const { paths, result, warnings, workbenchDir } = await runBatch(ctx, invocation.agent, args, runSignal, hooks)
        const combined = { ...result, warnings: [...new Set([...warnings, ...result.warnings])] }
        if (workbenchDir) {
          try {
            const sidecarPath = path.join(workbenchDir, 'job.json')
            const sidecar = JSON.parse(await fsp.readFile(sidecarPath, 'utf8'))
            sidecar.warnings = combined.warnings
            await fsp.writeFile(sidecarPath, JSON.stringify(sidecar, null, 2), 'utf8')
          } catch {
            // The workbench still loads if an old or partially written sidecar cannot be updated.
          }
        }
        if (server && args.runId !== undefined) {
          server.updateJob(args.runId, {
            status: 'done',
            counts: rowStatusCounts(result.rows),
            warnings: combined.warnings,
            mainCsv: paths.outputPath,
            detailCsv: args.details ? paths.detailPath : '',
            workbenchDir,
            progress: {
              phase: 'done',
              processed: result.rows.length,
              total: result.rows.length,
              current: null,
            },
          })
        }
        return { kind: 'success', text: commandText(combined, paths) }
      } catch (error) {
        const cancelled = invocation.signal.aborted || controller?.signal.aborted
        if (server && args.runId !== undefined) {
          server.updateJob(args.runId, {
            status: cancelled ? 'cancelled' : 'error',
            error: cancelled ? '识别已取消' : (error.message || '识别失败'),
          })
        }
        if (cancelled) return { kind: 'error', text: '样本编码识别已取消。' }
        return { kind: 'error', text: `样本编码识别失败：${error.message}` }
      } finally {
        if (args.runId !== undefined && controller !== undefined) {
          invocation.signal.removeEventListener('abort', abortOnHostCancel)
          if (activeRuns.get(args.runId) === controller) activeRuns.delete(args.runId)
        }
      }
    },
  }), 'sample-code-ocr: session command')


  ctx.effect(() => ctx.commands.register({
    name: 'sample_code_ocr_workbench_info',
    description: '获取本地识别工作台地址',
    recordInput: false,
    async handler() {
      const server = await workbenchReady
      return { kind: 'success', text: `BASE_URL=${server.baseUrl}\nTOKEN=${server.token}` }
    },
  }), 'sample-code-ocr: workbench info')

  ctx.effect(() => ctx.commands.register({
    name: 'sample_code_ocr_cancel',
    description: '取消正在运行的样本编码识别任务',
    input: { hint: '<runId>' },
    recordInput: false,
    handler(invocation) {
      const runId = invocation.rawInput.trim()
      if (runId === '') return { kind: 'error', text: '缺少 runId。' }
      const controller = activeRuns.get(runId)
      if (!controller) return { kind: 'error', text: `没有找到正在运行的识别任务：${runId}` }
      controller.abort(new Error('用户取消'))
      return { kind: 'success', text: '已请求取消识别任务。' }
    },
  }), 'sample-code-ocr: cancel command')

  ctx.effect(() => () => {
    for (const controller of activeRuns.values()) controller.abort(new Error('插件已卸载'))
    activeRuns.clear()
  }, 'sample-code-ocr: abort active runs on unload')



}
