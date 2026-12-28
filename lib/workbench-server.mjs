/**
 * Local review workbench server. It is intentionally bound to loopback and
 * protected by a per-process random token. The DSH page uses it for live
 * progress; the standalone HTML workbench uses it for review and autosave.
 */
import { randomBytes } from 'node:crypto'
import fsp from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'

import { parseCsv, stringifyCsv } from './csv.mjs'

const MAX_BODY_BYTES = 128 * 1024
const JOB_LIMIT = 30

function localTimestamp() {
  const date = new Date()
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function mediaTypeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === '.png') return 'image/png'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.gif') return 'image/gif'
  return 'image/jpeg'
}

function safeJobId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9._-]{1,160}$/.test(id) ? id : undefined
}

function compareRecord(code, recordCode) {
  if (!recordCode) return '原记录为空'
  if (!code) return '未识别'
  return String(code).toUpperCase() === String(recordCode).toUpperCase() ? '一致' : '不一致'
}

function setCell(header, rows, row, name, value) {
  let index = header.indexOf(name)
  if (index < 0) {
    header.push(name)
    for (const item of rows) item.push('')
    index = header.length - 1
  }
  row[index] = value
}

function countsFor(rows) {
  const counts = {
    total: rows.length,
    recognized: 0,
    needsReview: 0,
    unrecognized: 0,
    confirmed: 0,
    modified: 0,
    pending: 0,
  }
  for (const row of rows) {
    if (row.status === '已识别') counts.recognized++
    else if (row.status === '需复核') counts.needsReview++
    else if (row.status === '未识别') counts.unrecognized++
    if (row.manual === '已确认') counts.confirmed++
    if (row.modified || row.manual === '已修改') counts.modified++
    if (!row.manual) counts.pending++
  }
  return counts
}

export async function startWorkbenchServer({ htmlPath }) {
  const html = await fsp.readFile(htmlPath, 'utf8')
  const token = randomBytes(24).toString('hex')
  const jobs = new Map()
  const writeChains = new Map()
  let baseUrl = ''

  function setCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'content-type')
    res.setHeader('Cache-Control', 'no-store')
  }

  function sendJson(res, status, value) {
    setCors(res)
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(value))
  }

  function sendError(res, status, message) {
    sendJson(res, status, { ok: false, error: message })
  }

  function sendFile(res, bytes, filePath) {
    setCors(res)
    res.writeHead(200, {
      'Content-Type': mediaTypeForFile(filePath),
      'Content-Length': String(bytes.length),
      'Cache-Control': 'no-store',
    })
    res.end(bytes)
  }

  function sendHtml(res) {
    setCors(res)
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(html)
  }

  function pruneJobs() {
    if (jobs.size <= JOB_LIMIT) return
    const entries = [...jobs.values()].filter(job => job.status !== 'running').sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
    for (const job of entries.slice(0, Math.max(0, jobs.size - JOB_LIMIT))) jobs.delete(job.id)
  }

  function registerJob(input) {
    const id = safeJobId(input.id)
    if (!id) throw new Error('工作台任务 id 无效')
    const job = {
      id,
      dir: input.dir,
      workbenchDir: input.workbenchDir ?? '',
      mainCsv: input.mainCsv ?? '',
      detailCsv: input.detailCsv ?? '',
      status: 'running',
      progress: { phase: 'scan', processed: 0, total: 0, current: null },
      error: '',
      warnings: [],
      counts: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    jobs.set(id, job)
    pruneJobs()
    return job
  }

  function updateJob(id, patch) {
    const job = jobs.get(safeJobId(id) ?? '')
    if (!job) return undefined
    if (patch.progress !== undefined) job.progress = patch.progress
    if (patch.status !== undefined) job.status = patch.status
    if (patch.error !== undefined) job.error = patch.error
    if (patch.mainCsv !== undefined) job.mainCsv = patch.mainCsv
    if (patch.detailCsv !== undefined) job.detailCsv = patch.detailCsv
    if (patch.workbenchDir !== undefined) job.workbenchDir = patch.workbenchDir
    if (patch.counts !== undefined) job.counts = patch.counts
    if (patch.warnings !== undefined) job.warnings = patch.warnings
    job.updatedAt = Date.now()
    return job
  }

  async function loadSidecarJob(id, dir) {
    if (!id || !dir) return undefined
    const selectedDir = path.resolve(dir)
    const workbenchDir = path.join(selectedDir, '样本编码识别结果', '工作台', id)
    const sidecarPath = path.join(workbenchDir, 'job.json')
    let sidecar
    try {
      sidecar = JSON.parse(await fsp.readFile(sidecarPath, 'utf8'))
    } catch {
      return undefined
    }
    const job = {
      id,
      dir: selectedDir,
      workbenchDir,
      mainCsv: sidecar.mainCsv || path.join(selectedDir, '样本编码识别结果', '样本编码识别.csv'),
      detailCsv: sidecar.detailCsv || '',
      status: 'done',
      progress: { phase: 'done', processed: sidecar.rows?.length ?? 0, total: sidecar.rows?.length ?? 0, current: null },
      error: '',
      warnings: Array.isArray(sidecar.warnings) ? sidecar.warnings : [],
      counts: null,
      createdAt: Date.parse(sidecar.createdAt ?? '') || Date.now(),
      updatedAt: Date.now(),
      sidecarRows: Array.isArray(sidecar.rows) ? sidecar.rows : [],
      sidecar,
    }
    if (id !== 'library') jobs.set(id, job)
    return job
  }

  async function hydrateJob(job) {
    if (!job || job.sidecarRows !== undefined || !job.workbenchDir) return job
    try {
      const sidecar = JSON.parse(await fsp.readFile(path.join(job.workbenchDir, 'job.json'), 'utf8'))
      job.sidecar = sidecar
      job.sidecarRows = Array.isArray(sidecar.rows) ? sidecar.rows : []
      if (!job.mainCsv) job.mainCsv = sidecar.mainCsv ?? ''
      if (!job.detailCsv) job.detailCsv = sidecar.detailCsv ?? ''
    } catch {
      // A job that has not written its sidecar yet is still usable for progress.
    }
    return job
  }

  async function resolveJob(id, dir) {
    const key = safeJobId(id)
    if (!key) return undefined
    if (key === 'library') {
      // The persistent library is rewritten by every import and is scoped to its
      // directory. Always reload it instead of using a process-wide cached copy.
      return hydrateJob(await loadSidecarJob(key, dir))
    }
    const job = jobs.get(key) ?? await loadSidecarJob(key, dir)
    return hydrateJob(job)
  }

  async function readRows(job) {
    if (!job?.mainCsv) return []
    let text
    try {
      text = await fsp.readFile(job.mainCsv, 'utf8')
    } catch {
      return []
    }
    const csvRows = parseCsv(text)
    if (csvRows.length === 0) return []
    const header = csvRows[0]
    const dataRows = csvRows.slice(1).filter(row => row.some(cell => cell !== ''))
    const sidecarRows = job.sidecarRows ?? []
    const queryToken = encodeURIComponent(token)
    const dirQuery = job.dir ? `&dir=${encodeURIComponent(job.dir)}` : ''
    const base = `${baseUrl}/api/jobs/${encodeURIComponent(job.id)}/rows`
    return dataRows.map((dataRow, index) => {
      const value = name => {
        const at = header.indexOf(name)
        return at >= 0 ? (dataRow[at] ?? '') : ''
      }
      const side = sidecarRows[index] ?? {}
      const code = value('识别编号')
      const manual = value('人工处理')
      const candidates = value('候选值').split(' | ').map(item => item.trim()).filter(Boolean)
      const primary = candidates[0] ?? ''
      const modified = value('修改过') === '是'
        || manual === '已修改'
        || (Boolean(manual) && code !== primary)
      const cropUrls = Array.isArray(side.crops) ? side.crops.map(crop => ({
        rotation: Number(crop.rotation) || 0,
        url: `${base}/${index}/crop/${Number(crop.rotation) || 0}?token=${queryToken}${dirQuery}`,
      })) : []
      return {
        index,
        archive: side.archive ?? value('压缩包'),
        coordinate: side.coordinate ?? value('盒子坐标'),
        imagePath: side.imagePath ?? value('图片路径'),
        code,
        candidates,
        status: value('识别状态'),
        confidence: value('识别可信度'),
        recordCode: value('原记录编号'),
        recordCheck: value('记录核对'),
        notes: value('备注'),
        manual,
        manualAt: value('人工处理时间'),
        modified,
        boxName: side.boxName ?? value('盒名称'),
        slot: side.slot ?? value('格位'),
        sampleId: side.sampleId ?? value('样本ID'),
        primaryRotation: Number(side.primaryRotation) || 0,
        images: {
          original: side.original ? `${base}/${index}/original?token=${queryToken}${dirQuery}` : '',
          crops: cropUrls,
        },
      }
    })
  }

  function publicJob(job, rows) {
    return {
      id: job.id,
      status: job.status,
      error: job.error || '',
      warnings: job.warnings ?? [],
      progress: job.progress,
      exportedAt: job.exportedAt ?? '',
      dir: job.dir ?? '',
      mainCsv: job.mainCsv ?? '',
      detailCsv: job.detailCsv ?? '',
      counts: job.counts ?? countsFor(rows),
      rows,
    }
  }

  async function handleProgress(url, res) {
    const id = url.searchParams.get('job') ?? ''
    const job = jobs.get(safeJobId(id) ?? '')
    if (!job) return sendError(res, 404, '任务还没有开始或已过期')
    const liveUrl = job.progress?.current && job.workbenchDir
      ? `${baseUrl}/api/live?job=${encodeURIComponent(job.id)}&token=${encodeURIComponent(token)}&v=${encodeURIComponent(job.progress?.current?.index ?? 'x')}`
      : ''
    sendJson(res, 200, {
      ok: true,
      status: job.status,
      error: job.error || '',
      progress: job.progress,
      counts: job.counts,
      liveUrl,
    })
  }

  async function handleLive(url, res) {
    const id = url.searchParams.get('job') ?? ''
    const job = jobs.get(safeJobId(id) ?? '')
    if (!job?.workbenchDir) return sendError(res, 404, '没有正在处理的图片')
    try {
      const bytes = await fsp.readFile(path.join(job.workbenchDir, 'live.jpg'))
      sendFile(res, bytes, 'live.jpg')
    } catch {
      sendError(res, 404, '当前图片还没有准备好')
    }
  }

  async function handleJob(url, id, res) {
    const job = await resolveJob(id, url.searchParams.get('dir') ?? '')
    if (!job) return sendError(res, 404, '找不到识别任务')
    const rows = await readRows(job)
    if (job.status === 'done') job.counts = countsFor(rows)
    sendJson(res, 200, { ok: true, job: publicJob(job, rows) })
  }

  async function handleImage(url, id, indexText, kind, rotationText, res) {
    const job = await resolveJob(id, url.searchParams.get('dir') ?? '')
    if (!job) return sendError(res, 404, '找不到识别任务')
    const index = Number.parseInt(indexText, 10)
    if (!Number.isInteger(index) || index < 0) return sendError(res, 400, '行号无效')
    const side = (job.sidecarRows ?? [])[index]
    if (!side) return sendError(res, 404, '找不到这一行的图片')
    let relative
    if (kind === 'original') {
      relative = side.original
    } else if (kind === 'crop') {
      const rotation = Number.parseInt(rotationText, 10)
      const crop = (side.crops ?? []).find(item => Number(item.rotation) === rotation)
      relative = crop?.file
    }
    if (!relative) return sendError(res, 404, '找不到这张图片')
    const bytes = await fsp.readFile(path.join(job.workbenchDir, relative))
    sendFile(res, bytes, relative)
  }

  async function handleSave(req, url, id, indexText, res) {
    const job = await resolveJob(id, url.searchParams.get('dir') ?? '')
    if (!job) return sendError(res, 404, '找不到识别任务')
    if (!job.mainCsv) return sendError(res, 400, '找不到 CSV 输出文件')
    const index = Number.parseInt(indexText, 10)
    if (!Number.isInteger(index) || index < 0) return sendError(res, 400, '行号无效')
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY_BYTES) return sendError(res, 413, '保存内容过大')
      chunks.push(chunk)
    }
    let body
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return sendError(res, 400, '保存内容不是有效 JSON')
    }
    if (typeof body?.code !== 'string') return sendError(res, 400, '缺少编码')
    const action = body.action === 'confirm' ? 'confirm' : 'edit'
    const lockKey = path.resolve(job.mainCsv)
    const previous = writeChains.get(lockKey) ?? Promise.resolve()
    const operation = previous.catch(() => {}).then(async () => {
      const text = await fsp.readFile(job.mainCsv, 'utf8')
      const csvRows = parseCsv(text)
      if (csvRows.length === 0) throw new Error('CSV 为空')
      const header = csvRows[0]
      const dataRows = csvRows.slice(1).filter(row => row.some(cell => cell !== ''))
      const dataRow = dataRows[index]
      if (!dataRow) throw new Error('找不到要保存的行')
      const code = body.code.trim()
      const previousCode = (dataRow[header.indexOf('识别编号')] ?? '').trim()
      const recordIndex = header.indexOf('原记录编号')
      const recordCode = recordIndex >= 0 ? (dataRow[recordIndex] ?? '') : ''
      setCell(header, dataRows, dataRow, '识别编号', code)
      setCell(header, dataRows, dataRow, '记录核对', compareRecord(code, recordCode))
      if (action === 'edit' || code !== previousCode) setCell(header, dataRows, dataRow, '修改过', '是')
      setCell(header, dataRows, dataRow, '人工处理', action === 'confirm' ? '已确认' : '已修改')
      setCell(header, dataRows, dataRow, '人工处理时间', localTimestamp())
      const output = stringifyCsv([header, ...dataRows])
      const temp = `${job.mainCsv}.${process.pid}.${Date.now()}.tmp`
      await fsp.writeFile(temp, output, 'utf8')
      await fsp.rename(temp, job.mainCsv)
      const rows = await readRows(job)
      job.counts = countsFor(rows)
      return { row: rows[index], counts: job.counts, savedAt: localTimestamp() }
    })
    writeChains.set(lockKey, operation.catch(() => {}))
    try {
      const value = await operation
      sendJson(res, 200, { ok: true, ...value })
    } catch (error) {
      sendError(res, 500, error.message || '保存失败')
    }
  }

  async function handleExport(req, url, id, res) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY_BYTES) return sendError(res, 413, '导出参数过大')
      chunks.push(chunk)
    }
    let body = {}
    if (chunks.length > 0) {
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {
        return sendError(res, 400, '导出参数不是有效 JSON')
      }
    }
    const requestedDir = typeof body?.destDir === 'string' ? body.destDir.trim() : ''
    const boxName = typeof body?.boxName === 'string' ? body.boxName.trim() : ''
    if (!requestedDir) return sendError(res, 400, '请选择导出目录')
    const exportDir = path.resolve(requestedDir)
    try {
      const stat = await fsp.stat(exportDir)
      if (!stat.isDirectory()) return sendError(res, 400, '导出目标必须是目录')
    } catch {
      return sendError(res, 400, '导出目录不存在')
    }
    const job = await resolveJob(id, url.searchParams.get('dir') ?? '')
    if (!job) return sendError(res, 404, '找不到识别任务')
    if (job.status === 'running') return sendError(res, 409, '识别尚未完成，暂时不能导出。')
    if (!job.mainCsv) return sendError(res, 400, '找不到 CSV 输出文件')
    const lockKey = path.resolve(job.mainCsv)
    const previous = writeChains.get(lockKey) ?? Promise.resolve()
    const operation = previous.catch(() => {}).then(async () => {
      const rows = await readRows(job)
      const counts = countsFor(rows)
      const selectedRows = boxName ? rows.filter(row => row.boxName === boxName) : rows
      if (boxName && selectedRows.length === 0) {
        throw Object.assign(new Error(`没有找到盒子：${boxName}`), { status: 400 })
      }
      const exportedCounts = countsFor(selectedRows)
      if (exportedCounts.pending > 0) {
        const scope = boxName ? `盒子 ${boxName} 还有` : '还有'
        throw Object.assign(new Error(`${scope} ${exportedCounts.pending} 条待核查，请先完成确认或修改。`), { status: 409 })
      }
      const text = await fsp.readFile(job.mainCsv, 'utf8')
      const allRows = parseCsv(text)
      if (allRows.length === 0) throw new Error('CSV 为空')
      const header = allRows[0]
      const boxIndex = header.indexOf('盒名称')
      const dataRows = allRows.slice(1).filter(row => row.some(cell => cell !== ''))
      const exportRows = boxName
        ? dataRows.filter(row => (boxIndex >= 0 ? row[boxIndex] : '') === boxName)
        : dataRows
      if (exportRows.length === 0) throw new Error('没有可导出的行')
      const stamp = localTimestamp().replace(/[^\d]/g, '')
      const safeBox = boxName.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || '盒子'
      const filename = boxName
        ? `样本编码识别-已核查-${safeBox}-${stamp}-${String(Date.now() % 1000).padStart(3, '0')}.csv`
        : `样本编码识别-已核查-${stamp}-${String(Date.now() % 1000).padStart(3, '0')}.csv`
      const exportPath = path.join(exportDir, filename)
      const temp = `${exportPath}.${process.pid}.${Date.now()}.tmp`
      await fsp.writeFile(temp, stringifyCsv([header, ...exportRows]), 'utf8')
      await fsp.rename(temp, exportPath)
      job.exportedAt = localTimestamp()
      job.counts = counts
      return { exportPath, counts, exportedCounts, boxName, exportedAt: job.exportedAt }
    })
    writeChains.set(lockKey, operation.catch(() => {}))
    try {
      const value = await operation
      sendJson(res, 200, { ok: true, ...value })
    } catch (error) {
      sendError(res, error.status || 500, error.message || '导出失败')
    }
  }

  async function handle(req, res) {
    setCors(res)
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    const url = new URL(req.url ?? '/', baseUrl || 'http://127.0.0.1')
    if (url.searchParams.get('token') !== token) return sendError(res, 403, '访问令牌无效')
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/workbench')) return sendHtml(res)
    if (req.method === 'GET' && url.pathname === '/api/progress') return handleProgress(url, res)
    if (req.method === 'GET' && url.pathname === '/api/live') return handleLive(url, res)
    const jobMatch = /^\/api\/jobs\/([^/]+)$/.exec(url.pathname)
    if (req.method === 'GET' && jobMatch) return handleJob(url, decodeURIComponent(jobMatch[1]), res)
    const imageMatch = /^\/api\/jobs\/([^/]+)\/rows\/(\d+)\/(original|crop)\/?([^/]*)$/.exec(url.pathname)
    if (req.method === 'GET' && imageMatch) {
      return handleImage(url, decodeURIComponent(imageMatch[1]), imageMatch[2], imageMatch[3], imageMatch[4], res)
    }
    const saveMatch = /^\/api\/jobs\/([^/]+)\/rows\/(\d+)$/.exec(url.pathname)
    if (req.method === 'POST' && saveMatch) return handleSave(req, url, decodeURIComponent(saveMatch[1]), saveMatch[2], res)
    const exportMatch = /^\/api\/jobs\/([^/]+)\/export$/.exec(url.pathname)
    if (req.method === 'POST' && exportMatch) return handleExport(req, url, decodeURIComponent(exportMatch[1]), res)
    if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/api/health')) return sendJson(res, 200, { ok: true })
    sendError(res, 404, '未找到接口')
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      if (!res.headersSent) sendError(res, 500, error.message || '工作台服务出错')
      else res.end()
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  baseUrl = `http://127.0.0.1:${address.port}`

  return {
    baseUrl,
    token,
    workbenchUrl: `${baseUrl}/?token=${token}`,
    registerJob,
    updateJob,
    async close() {
      await new Promise(resolve => server.close(resolve))
    },
  }
}
