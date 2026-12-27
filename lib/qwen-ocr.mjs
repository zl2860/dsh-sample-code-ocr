/**
 * Direct Alibaba Cloud Model Studio (DashScope) Qwen-OCR engine.
 *
 * Uses the OpenAI-compatible chat completions endpoint with the OCR model and
 * the plugin's sample-tube prompt. The API key is never written to CSV files
 * or logs.
 */

export const QWEN_OCR_DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1'
export const QWEN_OCR_DEFAULT_MODEL = 'qwen3.5-ocr'

function nonEmpty(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : ''
}

let runtimeConfig = null

export function configureQwenOcr(config) {
  const apiKey = nonEmpty(config?.qwenApiKey)
  if (!apiKey) {
    runtimeConfig = null
    return
  }
  const baseUrl = nonEmpty(config?.qwenBaseUrl) || QWEN_OCR_DEFAULT_BASE_URL
  runtimeConfig = {
    apiKey,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    model: nonEmpty(config?.qwenModel) || QWEN_OCR_DEFAULT_MODEL,
  }
}

export function resolveQwenOcrConfig() {
  return runtimeConfig
}

export function validateQwenOcrKey(apiKey) {
  const value = String(apiKey ?? '').trim()
  if (value === '') return 'Qwen OCR API Key 为空'
  if (/[^\x20-\x7E]/.test(value)) {
    return 'Qwen OCR API Key 只能包含英文字符、数字和常见英文符号，请只从阿里云百炼复制 API Key。'
  }
  if (/\s/.test(value)) return 'Qwen OCR API Key 不能包含空格或换行。'
  if (value.length < 16) return 'Qwen OCR API Key 太短，请检查是否复制完整。'
  return ''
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

export async function callQwenOcr(config, images, prompt, options = {}) {
  const { maxTokens = 1200, signal } = options
  if (!config?.apiKey) throw new Error('Qwen OCR 还没有配置 API Key')
  const keyProblem = validateQwenOcrKey(config.apiKey)
  if (keyProblem) throw new Error(keyProblem)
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
      }),
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error(`Qwen OCR 请求失败：${error.message || '网络错误'}`)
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
    throw new Error(`Qwen OCR 调用失败（HTTP ${response.status}）：${message}`)
  }
  const choice = Array.isArray(payload?.choices) ? payload.choices[0] : undefined
  const messageContent = choice?.message?.content
  const text = Array.isArray(messageContent)
    ? messageContent.map(part => typeof part === 'string' ? part : (part?.text ?? '')).join('')
    : (typeof messageContent === 'string' ? messageContent : '')
  if (text.trim() === '') {
    throw new Error(`Qwen OCR 没有返回文字（${choice?.finish_reason || 'empty'}）`)
  }
  return {
    text,
    usage: normalizeUsage(payload.usage),
    finish: 'stop',
  }
}
