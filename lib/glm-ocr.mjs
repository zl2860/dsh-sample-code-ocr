/**
 * Direct Zhipu GLM-OCR engine.
 *
 * Label crops are sent to the official document parsing endpoint
 * (/layout_parsing, model glm-ocr). The Markdown text is converted into the
 * plugin's JSON answer contract. GLM-OCR is the only recognition engine; the
 * API key is never written to the CSV or plugin logs.
 */
import { createHash } from 'node:crypto'

export const GLM_OCR_DEFAULT_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4'
export const GLM_OCR_DEFAULT_MODEL = 'glm-ocr'
export const GLM_CHAT_DEFAULT_MODEL = 'glm-4.6v-flash'

function nonEmpty(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : ''
}

let runtimeConfig = null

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
  const apiKey = nonEmpty(config?.apiKey)
  if (!apiKey) {
    runtimeConfig = null
    return
  }
  const baseUrl = nonEmpty(config?.baseUrl) || GLM_OCR_DEFAULT_BASE_URL
  runtimeConfig = {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    model: nonEmpty(config?.model) || GLM_CHAT_DEFAULT_MODEL,
  }
}

export function resolveGlmOcrConfig() {
  return runtimeConfig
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
  return createHash('sha256').update(data).update(String(config.model)).digest('hex')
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
        model: config.model,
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
    throw new Error('智谱 GLM-OCR 没有返回文字（empty）')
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

export async function callGlmOcr(config, images, prompt, options = {}) {
  if (!config?.apiKey) throw new Error('GLM-OCR 还没有配置 API Key')
  const keyProblem = validateGlmOcrKey(config.apiKey)
  if (keyProblem) throw new Error(keyProblem)
  if (config.model === GLM_OCR_DEFAULT_MODEL) return callLayout(config, images, prompt, options)
  return callChat(config, images, prompt, options)
}
