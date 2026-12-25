/**
 * Direct Zhipu GLM-OCR engine.
 *
 * Label crops are sent to the official document parsing endpoint
 * (/layout_parsing, model glm-ocr). The Markdown text is converted into the
 * plugin's JSON answer contract. GLM-OCR is the only recognition engine; the
 * API key is never written to the CSV or plugin logs.
 */
import { createHash } from 'node:crypto'

import { cropLabelVariant } from './images.mjs'

export const GLM_OCR_DEFAULT_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4'
export const GLM_OCR_DEFAULT_MODEL = 'glm-ocr'
export const GLM_CHAT_DEFAULT_MODEL = 'glm-4.6v-flash'
export const GLM_HYBRID_MODEL = 'hybrid'

function nonEmpty(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : ''
}

let runtimeConfig = null
let runtimeProvider = 'dsh'

/**
 * Zhipu API keys are ASCII. A pasted key often picks up a Chinese note or a
 * chat sentence; fetch rejects that before the request is sent, so validate
 * locally and return a useful message instead of a ByteString error.
 */
export function validateGlmOcrKey(apiKey) {
  const value = String(apiKey ?? '').trim()
  if (value === '') return 'API Key 为空'
  if (/[^\x20-\x7E]/.test(value)) {
    return 'API Key 只能包含英文字符、数字和常见英文符号。请只复制智谱控制台里的 API Key，不要带上中文说明或聊天内容。'
  }
  if (/\s/.test(value)) return 'API Key 不能包含空格或换行。'
  if (value.length < 16) return 'API Key 太短，请检查是否复制完整。'
  return ''
}

/**
 * Read the GLM-OCR configuration from the DSH plugin settings. The API key is
 * entered in DSH's plugin configuration page, not in a separate JSON file.
 */
export function configureGlmOcr(config) {
  runtimeProvider = nonEmpty(config?.provider) || 'dsh'
  const apiKey = nonEmpty(config?.apiKey)
  if (!apiKey) {
    runtimeConfig = null
    return
  }
  const baseUrl = nonEmpty(config?.baseUrl) || GLM_OCR_DEFAULT_BASE_URL
  runtimeConfig = {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    model: nonEmpty(config?.model) || GLM_HYBRID_MODEL,
  }
}

export function resolveGlmOcrConfig() {
  return runtimeConfig
}

export function resolveRecognitionProvider() {
  return runtimeProvider
}

function numberOrUndefined(value) {
  return Number.isFinite(value) ? value : undefined
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const inputTokens = numberOrUndefined(usage.prompt_tokens)
  const outputTokens = numberOrUndefined(usage.completion_tokens)
  const totalTokens = numberOrUndefined(usage.total_tokens)
  const cachedTokens = numberOrUndefined(usage.prompt_tokens_details?.cached_tokens)
  if (inputTokens === undefined && outputTokens === undefined && totalTokens === undefined) return null
  return {
    inputTokens: inputTokens ?? 0,
    outputTokens: outputTokens ?? 0,
    totalTokens: totalTokens ?? (inputTokens ?? 0) + (outputTokens ?? 0),
    cacheReadTokens: cachedTokens ?? 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
  }
}

function imageContentUrl(image) {
  const data = Buffer.isBuffer(image.data)
    ? image.data
    : Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)
  return `data:${image.mediaType || 'image/jpeg'};base64,${data.toString('base64')}`
}

const layoutCache = new Map()
const LAYOUT_CACHE_LIMIT = 200

function codeTokens(text) {
  const normalized = String(text ?? '').normalize('NFKC')
  const tokens = normalized.match(/[A-Za-z0-9][A-Za-z0-9-]{4,23}/g) ?? []
  const codes = []
  for (const token of tokens) {
    const compact = token.replace(/^-+|-+$/g, '').replace(/-/g, '')
    if (compact.length < 5 || compact.length > 24) continue
    if (!/\d/.test(compact)) continue
    if (!/[A-Za-z]/.test(compact) && compact.length < 6) continue
    const value = compact.toUpperCase()
    if (!codes.includes(value)) codes.push(value)
  }
  return codes
}

function codeScore(code) {
  let score = code.length >= 6 && code.length <= 12 ? 2 : 1
  if (/^LQ\d/i.test(code)) score += 2
  if (/^\d+$/.test(code)) score += 1
  return score
}

function layoutText(payload) {
  if (typeof payload?.md_results === 'string' && payload.md_results.trim() !== '') return payload.md_results
  const details = Array.isArray(payload?.layout_details) ? payload.layout_details.flat(Infinity) : []
  return details
    .map(item => typeof item === 'string' ? item : (item?.content ?? ''))
    .filter(Boolean)
    .join('\n')
}

function cacheKeyFor(config, image) {
  const data = Buffer.isBuffer(image.data)
    ? image.data
    : Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)
  return createHash('sha256').update(data).update(String(GLM_OCR_DEFAULT_MODEL)).digest('hex')
}

function rememberLayout(key, value) {
  layoutCache.set(key, value)
  if (layoutCache.size > LAYOUT_CACHE_LIMIT) {
    const oldest = layoutCache.keys().next().value
    if (oldest !== undefined) layoutCache.delete(oldest)
  }
}

async function requestLayout(config, image, signal) {
  const key = cacheKeyFor(config, image)
  const cached = layoutCache.get(key)
  if (cached) return { ...cached, usage: null, cached: true }
  let response
  try {
    response = await fetch(`${config.baseUrl}/layout_parsing`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GLM_OCR_DEFAULT_MODEL,
        file: imageContentUrl(image),
      }),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error(`智谱 GLM-OCR 请求失败：${error.message || '网络错误'}`)
  }
  const raw = await response.text()
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    payload = undefined
  }
  if (!response.ok) {
    const message = payload?.error?.message || payload?.message || raw.slice(0, 500) || '未知错误'
    throw new Error(`智谱 GLM-OCR 调用失败（HTTP ${response.status}）：${message}`)
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('智谱 GLM-OCR 返回的不是有效 JSON')
  }
  const text = layoutText(payload)
  if (text.trim() === '') {
    return { text: '', codes: [], usage: normalizeUsage(payload.usage), cached: false }
  }
  const value = {
    text,
    codes: codeTokens(text),
    usage: normalizeUsage(payload.usage),
    cached: false,
  }
  rememberLayout(key, value)
  return value
}

/**
 * Call GLM-OCR's official document parsing endpoint. Each rotation variant is
 * parsed separately; the plugin then reports the strongest observed code and
 * the other code-like candidates. A short modal cache avoids paying twice for
 * the pipeline's verification pass on the same image.
 */
async function callLayout(config, images, prompt, options = {}) {
  const { signal } = options
  const observations = []
  let usage = null
  for (const image of images) {
    const result = await requestLayout(config, image, signal)
    usage = addUsageInto(usage, result.usage)
    observations.push({
      rotation: Number(image.rotation) || 0,
      text: result.text,
      codes: result.codes,
    })
  }
  const counts = new Map()
  for (const observation of observations) {
    for (const code of observation.codes) counts.set(code, (counts.get(code) ?? 0) + 1)
  }
  const codes = [...counts.entries()]
    .map(([code, count]) => ({ code, count, score: count * 10 + codeScore(code) }))
    .sort((left, right) => right.score - left.score || left.code.length - right.code.length)
  const primary = codes[0]?.code ?? ''
  const alternatives = codes.slice(1).map(item => item.code).slice(0, 4)
  const matching = observations.filter(observation => observation.codes.includes(primary))
  const rotation = (matching[0] ?? observations[0])?.rotation ?? 0
  const confidence = primary === ''
    ? 'low'
    : (codes.length === 1 && matching.length >= 2 ? 'high' : 'medium')
  const raw = (matching[0] ?? observations[0])?.text ?? ''
  const text = JSON.stringify({ rotation, code: primary, alternatives, confidence, raw })
  return { text, usage, finish: 'stop' }
}

function addUsageInto(total, usage) {
  if (!usage) return total
  const next = total ?? {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
  }
  for (const key of ['inputTokens', 'outputTokens', 'totalTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens']) {
    if (Number.isFinite(usage[key])) next[key] += usage[key]
  }
  return next
}


/**
 * Chat mode for general GLM vision models. The sample-tube task needs the
 * targeted prompt to ignore bottle labels, barcodes and background text; the
 * document-parsing endpoint does not accept that prompt.
 */
async function callChat(config, images, prompt, options = {}) {
  const { maxTokens = 1200, signal } = options
  const content = images.map(image => ({
    type: 'image_url',
    image_url: { url: imageContentUrl(image) },
  }))
  content.push({ type: 'text', text: prompt })
  let response
  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content }],
        temperature: 0,
        max_tokens: maxTokens,
        stream: false,
        thinking: { type: 'disabled' },
      }),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error(`智谱 GLM 请求失败：${error.message || '网络错误'}`)
  }
  const raw = await response.text()
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    payload = undefined
  }
  if (!response.ok) {
    const message = payload?.error?.message || payload?.message || raw.slice(0, 500) || '未知错误'
    throw new Error(`智谱 GLM 调用失败（HTTP ${response.status}）：${message}`)
  }
  const choice = Array.isArray(payload?.choices) ? payload.choices[0] : undefined
  const messageContent = choice?.message?.content
  const text = Array.isArray(messageContent)
    ? messageContent.map(part => typeof part === 'string' ? part : (part?.text ?? '')).join('')
    : (typeof messageContent === 'string' ? messageContent : '')
  if (text.trim() === '') {
    throw new Error(`智谱 GLM 没有返回文字（${choice?.finish_reason || 'empty'}）`)
  }
  return {
    text,
    usage: normalizeUsage(payload.usage),
    finish: 'stop',
  }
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

function locatorPromptFor(prompt) {
  return [
    prompt,
    '',
    '这次还要在返回的同一个 JSON 中增加 bbox 字段，定位手写编号所在的那块小标签。',
    'bbox 用 0 到 1000 的归一化坐标 [x1,y1,x2,y2]，坐标对应 rotation 指定的那张旋转图；只框住手写编号所在的小标签，不要框整支管子、水瓶或背景。',
    '返回格式：{"rotation":0,"bbox":[x1,y1,x2,y2],"code":"最可能编号","alternatives":[],"confidence":"high|medium|low"}',
    '如果看不到目标标签，bbox 返回 [0,0,0,0]，code 返回空字符串，confidence 返回 low。',
  ].join('\n')
}

function isRateLimited(error) {
  return /HTTP 429|访问量过大|访问量|稍后再试|繁忙/.test(String(error?.message ?? ''))
}

function emptyAnswer() {
  return JSON.stringify({ rotation: 0, code: '', alternatives: [], confidence: 'low', raw: '' })
}

function parseAnswerJson(text) {
  const value = extractJsonObject(text)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const rotationValue = Number(value.rotation)
  const rotation = [0, 90, 180, 270].includes(rotationValue) ? rotationValue : 0
  const bbox = Array.isArray(value.bbox) && value.bbox.length === 4
    ? value.bbox.map(Number)
    : undefined
  const validBbox = bbox && bbox.every(Number.isFinite) && bbox[2] > bbox[0] && bbox[3] > bbox[1] && bbox[2] > 0 && bbox[3] > 0
  return {
    rotation,
    bbox: validBbox ? bbox : undefined,
    code: typeof value.code === 'string' ? value.code : '',
    alternatives: Array.isArray(value.alternatives) ? value.alternatives.filter(item => typeof item === 'string') : [],
    confidence: ['high', 'medium', 'low'].includes(String(value.confidence).toLowerCase())
      ? String(value.confidence).toLowerCase()
      : 'low',
    raw: typeof value.raw === 'string' ? value.raw : String(text ?? ''),
  }
}

function normalizeCode(value) {
  return String(value ?? '').replace(/\s+/g, '').toUpperCase()
}

function mergeAlternatives(...lists) {
  const merged = []
  for (const list of lists) {
    for (const value of list) {
      const text = String(value ?? '').trim()
      if (!text) continue
      if (merged.some(existing => normalizeCode(existing) === normalizeCode(text))) continue
      merged.push(text)
      if (merged.length >= 4) return merged
    }
  }
  return merged
}

/**
 * Two-stage recognition: GLM-4.6V-Flash locates the handwritten label and picks
 * the reading direction; GLM-OCR then reads both the selected view and a tight
 * label crop. The full selected view is preferred because over-tight crops can
 * clip edge digits; the crop and flash code are fallbacks. If the free flash
 * model is rate-limited, the original four-view GLM-OCR layout call is used.
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function callHybrid(config, images, prompt, options = {}) {
  let flash
  for (let attempt = 0; ; attempt++) {
    try {
      flash = await callChat(
        { ...config, model: GLM_CHAT_DEFAULT_MODEL },
        images,
        locatorPromptFor(prompt),
        options,
      )
      break
    } catch (error) {
      if (!isRateLimited(error)) throw error
      if (attempt >= 2) return callLayout(config, images, prompt, options)
      const baseDelay = Number.isFinite(options.retryDelayMs) ? Math.max(0, options.retryDelayMs) : 1500
      await sleep(baseDelay * (attempt + 1))
    }
  }
  const located = parseAnswerJson(flash.text)
  if (!located) return callLayout(config, images, prompt, options)
  let usage = flash.usage
  if (!located.bbox) {
    const text = JSON.stringify({
      rotation: located.rotation,
      code: located.code,
      alternatives: located.alternatives,
      confidence: located.confidence,
      raw: located.raw,
    })
    return { text, usage, finish: 'stop' }
  }
  const variant = images.find(image => Number(image.rotation) === located.rotation) ?? images[0]
  const label = cropLabelVariant(variant, located.bbox)
  const fullCall = await callLayout(config, images, prompt, options)
  usage = addUsageInto(usage, fullCall.usage)
  const full = parseAnswerJson(fullCall.text) ?? parseAnswerJson(emptyAnswer())
  let crop = undefined
  if (label) {
    const cropCall = await callLayout(config, [label], prompt, options)
    usage = addUsageInto(usage, cropCall.usage)
    crop = parseAnswerJson(cropCall.text)
  }
  const fullCode = full?.code ?? ''
  const cropCode = crop?.code ?? ''
  const flashCode = located.code
  const fullNorm = normalizeCode(fullCode)
  const cropNorm = normalizeCode(cropCode)
  const flashNorm = normalizeCode(flashCode)
  const agreement = (fullNorm && fullNorm === flashNorm)
    || (fullNorm && fullNorm === cropNorm)
    || (cropNorm && cropNorm === flashNorm)
  const code = fullCode || cropCode || flashCode
  const confidence = code === '' ? 'low' : (agreement ? 'high' : 'medium')
  const text = JSON.stringify({
    rotation: full?.rotation ?? located.rotation,
    code,
    alternatives: mergeAlternatives(full?.alternatives ?? [], crop?.alternatives ?? [], located.alternatives),
    confidence,
    raw: full?.raw || crop?.raw || located.raw || '',
  })
  return { text, usage, finish: 'stop' }
}

export async function callGlmOcr(config, images, prompt, options = {}) {
  if (!config?.apiKey) throw new Error('GLM-OCR 还没有配置 API Key')
  const keyProblem = validateGlmOcrKey(config.apiKey)
  if (keyProblem) throw new Error(keyProblem)
  if (config.model === GLM_HYBRID_MODEL) return callHybrid(config, images, prompt, options)
  if (config.model === GLM_OCR_DEFAULT_MODEL) return callLayout(config, images, prompt, options)
  return callChat(config, images, prompt, options)
}
